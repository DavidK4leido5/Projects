package worker

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/email"
	"github.com/davidk4leido5/taskflow-api/internal/notification"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

const (
	digestDateLayout   = "2006-01-02"
	digestTickInterval = time.Minute
	// digestCatchupHours keeps the digest eligible for a few hours after the
	// configured hour, so a deploy or restart that misses the exact hour still
	// sends that day's digest. Claims keep retries at-most-once per user.
	digestCatchupHours = 3
)

// dailyDigestLoop runs the all-users digest pass during the configured local
// hour and a short catch-up window after it. The claim table makes repeated
// ticks harmless, and the loop remembers the date it completed so it stops
// querying until tomorrow.
func (w *Worker) dailyDigestLoop(ctx context.Context) {
	if !w.config.DailyDigestEnabled {
		w.logger.Info("daily digest disabled")
		return
	}
	loc := w.config.Location()
	hour := w.config.DailyDigestHour
	w.logger.Info("daily digest loop started", "hour", hour, "timezone", loc.String())
	lastDate := ""
	tick := func() {
		now := time.Now()
		date, due := digestRunDate(now, loc, hour)
		if !due || date == lastDate {
			return
		}
		if w.runDailyDigestAll(ctx, now) {
			lastDate = date
		}
	}
	tick()
	ticker := time.NewTicker(digestTickInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			tick()
		}
	}
}

// digestRunDate reports whether now falls in the configured local digest hour
// or the catch-up window after it, and returns the local date used as the
// dedupe key.
func digestRunDate(now time.Time, loc *time.Location, hour int) (string, bool) {
	if loc == nil {
		loc = time.UTC
	}
	local := now.In(loc)
	if local.Hour() < hour || local.Hour() >= hour+digestCatchupHours {
		return "", false
	}
	return local.Format(digestDateLayout), true
}

// runDailyDigestAll runs the digest for every active workspace member. One
// user's failure is logged and the pass continues; it reports whether every
// user succeeded so the loop can retry transient failures within the hour.
func (w *Worker) runDailyDigestAll(ctx context.Context, now time.Time) bool {
	users, err := w.store.ActiveDigestUsers(ctx)
	if err != nil {
		if errors.Is(err, context.Canceled) {
			return false
		}
		w.logger.Error("daily digest user scan failed", "error", err)
		return false
	}
	allOK := true
	for _, user := range users {
		if ctx.Err() != nil {
			return false
		}
		if err := w.runDailyDigestForUser(ctx, user, now); err != nil {
			w.logger.Error("daily digest failed", "userId", user.UserID, "error", err)
			allOK = false
		}
	}
	return allOK
}

// RunDailyDigestForUser sends the combined daily digest for one active user,
// without touching every other workspace user. It is meant for verification;
// the loop owns the schedule and DAILY_DIGEST_ENABLED. now decides the local
// digest date and the 24-hour update window (a zero now uses the current time).
func (w *Worker) RunDailyDigestForUser(ctx context.Context, userID string, now time.Time) error {
	if now.IsZero() {
		now = time.Now()
	}
	user, err := w.store.DigestUserByID(ctx, userID)
	if err != nil {
		return err
	}
	return w.runDailyDigestForUser(ctx, user, now)
}

// runDailyDigestForUser claims the day, builds and writes the in-app digest,
// then sends at most one email. Empty digests are marked skipped. An email
// failure is recorded on the digest row and returned; the caller keeps going.
func (w *Worker) runDailyDigestForUser(ctx context.Context, user store.DigestUser, now time.Time) error {
	if now.IsZero() {
		now = time.Now()
	}
	localNow := now.In(w.config.Location())
	digestDate := localNow.Format(digestDateLayout)
	tomorrow := localNow.AddDate(0, 0, 1).Format(digestDateLayout)

	claimed, err := w.store.ClaimDailyDigest(ctx, user.UserID, digestDate)
	if err != nil {
		return fmt.Errorf("claim daily digest: %w", err)
	}
	if !claimed {
		return nil
	}

	// Release only while nothing has been created or sent, so a transient
	// pre-send failure can retry without risking a double send.
	release := func() {
		if releaseErr := w.store.ReleaseDailyDigest(ctx, user.UserID, digestDate); releaseErr != nil {
			w.logger.Warn("release daily digest claim failed",
				"userId", user.UserID, "digestDate", digestDate, "error", releaseErr)
		}
	}

	reminders, err := w.store.LoadDigestReminders(ctx, user.UserID, tomorrow)
	if err != nil {
		release()
		return fmt.Errorf("load digest reminders: %w", err)
	}
	updates, err := w.store.LoadDigestUpdates(ctx, user.UserID, now.Add(-24*time.Hour), now)
	if err != nil {
		release()
		return fmt.Errorf("load digest updates: %w", err)
	}

	digest, ok := notification.BuildDigest(notification.DigestInput{
		UserName:  user.Name,
		Today:     digestDate,
		Reminders: reminders,
		Updates:   updates,
		AppURL:    w.config.AppURL,
	})
	if !ok {
		if err := w.store.MarkDailyDigestEmail(ctx, user.UserID, digestDate, store.DigestEmailSkipped, "", ""); err != nil {
			return fmt.Errorf("mark empty daily digest skipped: %w", err)
		}
		w.logger.Info("daily digest skipped: nothing to send",
			"userId", user.UserID, "digestDate", digestDate)
		return nil
	}

	notificationID, err := w.store.CreateDigestNotification(ctx, user.UserID, digestDate, digest)
	if err != nil {
		release()
		return fmt.Errorf("create daily digest notification: %w", err)
	}

	to := strings.TrimSpace(user.Email)
	if !w.config.NotificationEmailEnabled || to == "" {
		reason := "notification email disabled"
		if w.config.NotificationEmailEnabled {
			reason = "user has no email"
		}
		if err := w.store.MarkDailyDigestEmail(ctx, user.UserID, digestDate, store.DigestEmailSkipped, "", ""); err != nil {
			return fmt.Errorf("mark daily digest email skipped: %w", err)
		}
		w.logger.Info("daily digest email skipped",
			"userId", user.UserID, "digestDate", digestDate,
			"notificationId", notificationID, "reason", reason)
		return nil
	}
	if w.mailer == nil {
		const message = "email sender not configured"
		if err := w.store.MarkDailyDigestEmail(ctx, user.UserID, digestDate, store.DigestEmailFailed, "", message); err != nil {
			w.logger.Warn("mark daily digest email failed",
				"userId", user.UserID, "digestDate", digestDate, "error", err)
		}
		return errors.New("daily digest: " + message)
	}

	providerID, sendErr := w.mailer.Send(ctx, dailyDigestEmailMessage(to, user.UserID, digestDate, digest))
	if sendErr != nil {
		if markErr := w.store.MarkDailyDigestEmail(ctx, user.UserID, digestDate, store.DigestEmailFailed, "", sendErr.Error()); markErr != nil {
			w.logger.Warn("mark daily digest email failed",
				"userId", user.UserID, "digestDate", digestDate, "error", markErr)
		}
		return fmt.Errorf("send daily digest email: %w", sendErr)
	}
	if err := w.store.MarkDailyDigestEmail(ctx, user.UserID, digestDate, store.DigestEmailSent, providerID, ""); err != nil {
		return fmt.Errorf("mark daily digest email sent: %w", err)
	}
	w.logger.Info("daily digest sent",
		"userId", user.UserID, "digestDate", digestDate,
		"notificationId", notificationID,
		"reminders", digest.ReminderCount, "updates", digest.UpdateCount,
		"emailProviderId", providerID)
	return nil
}

// dailyDigestIdempotencyKey makes the provider dedupe a retried send for the
// same user and local digest date.
func dailyDigestIdempotencyKey(userID, digestDate string) string {
	return "daily-digest:" + userID + ":" + digestDate
}

// dailyDigestEmailMessage builds the provider message. HTML carries the branded
// digest template; Task stays empty so no single-task footer is added.
func dailyDigestEmailMessage(to, userID, digestDate string, digest notification.Digest) email.Message {
	return email.Message{
		To:             to,
		Subject:        digest.Subject,
		Body:           digest.EmailBody,
		HTML:           digest.EmailHTML,
		IdempotencyKey: dailyDigestIdempotencyKey(userID, digestDate),
	}
}
