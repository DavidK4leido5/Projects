package queue

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Message struct {
	ID        int64
	ReadCount int32
	Body      []byte
}

type Client struct {
	pool *pgxpool.Pool
}

func New(pool *pgxpool.Pool) *Client {
	return &Client{pool: pool}
}

// Send publishes a message inside the caller's transaction. The task write and
// the event enqueue therefore commit or roll back together.
func (c *Client) Send(ctx context.Context, tx pgx.Tx, queueName string, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal queue message: %w", err)
	}
	if _, err := tx.Exec(ctx, "select pgmq.send($1::text, $2::jsonb)", queueName, body); err != nil {
		return fmt.Errorf("send to %s: %w", queueName, err)
	}
	return nil
}

func (c *Client) Read(ctx context.Context, queueName string, visibilitySeconds, batchSize int) ([]Message, error) {
	rows, err := c.pool.Query(ctx,
		"select msg_id, read_ct, message from pgmq.read($1::text, $2::integer, $3::integer)",
		queueName, visibilitySeconds, batchSize,
	)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", queueName, err)
	}
	defer rows.Close()

	messages := make([]Message, 0, batchSize)
	for rows.Next() {
		var message Message
		if err := rows.Scan(&message.ID, &message.ReadCount, &message.Body); err != nil {
			return nil, fmt.Errorf("scan %s message: %w", queueName, err)
		}
		messages = append(messages, message)
	}
	return messages, rows.Err()
}

func (c *Client) Delete(ctx context.Context, queueName string, messageID int64) error {
	_, err := c.pool.Exec(ctx, "select pgmq.delete($1::text, $2::bigint)", queueName, messageID)
	return err
}

func (c *Client) Archive(ctx context.Context, queueName string, messageID int64) error {
	_, err := c.pool.Exec(ctx, "select pgmq.archive($1::text, $2::bigint)", queueName, messageID)
	return err
}
