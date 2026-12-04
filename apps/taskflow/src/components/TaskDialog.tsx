import { AlertTriangle, Loader2, Plus, X } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import type { TaskInput, TaskPriority } from "../lib/types";
import { Modal } from "./Modal";

interface TaskDialogProps {
  open: boolean;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: TaskInput) => void;
}

export function TaskDialog({ open, submitting, error, onClose, onSubmit }: TaskDialogProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueAt, setDueAt] = useState("");
  const [notifyEmail, setNotifyEmail] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  function requestClose() {
    if (!submitting) {
      onClose();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedEmail = notifyEmail.trim();

    if (!trimmedTitle) {
      setFormError("Add a short title before creating the task.");
      return;
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError("Use a valid email address for notifications, or leave it blank.");
      return;
    }

    let dueAtIso: string | undefined;

    if (dueAt) {
      const parsedDue = new Date(dueAt);

      if (Number.isNaN(parsedDue.getTime())) {
        setFormError("That due date could not be read. Pick another one.");
        return;
      }

      dueAtIso = parsedDue.toISOString();
    }

    setFormError(null);
    onSubmit({
      title: trimmedTitle,
      description: description.trim() || undefined,
      priority,
      dueAt: dueAtIso,
      notifyEmail: trimmedEmail || undefined,
    });
  }

  return (
    <Modal
      open={open}
      labelledBy="create-task-title"
      onClose={requestClose}
      className="modal--task"
    >
      <div className="modal__head">
        <div>
          <p className="eyebrow">New task</p>
          <h2 id="create-task-title">Add something to the flow</h2>
        </div>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={requestClose}
          aria-label="Close new task dialog"
          disabled={submitting}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <p className="modal__lede">Created through the API, then broadcast to every open board.</p>

      {error || formError ? (
        <div className="banner banner--error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{formError ?? error}</span>
        </div>
      ) : null}

      <form className="task-form" onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor="task-title">Title</label>
          <input
            id="task-title"
            className="input"
            data-autofocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Draft the migration checklist"
            required
            disabled={submitting}
          />
        </div>

        <div className="form-field">
          <label htmlFor="task-description">
            Description <span className="field-optional">Optional</span>
          </label>
          <textarea
            id="task-description"
            className="textarea"
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Context, links, or what done looks like."
            disabled={submitting}
          />
        </div>

        <div className="form-row">
          <div className="form-field">
            <label htmlFor="task-priority">Priority</label>
            <select
              id="task-priority"
              className="select"
              value={priority}
              onChange={(event) => setPriority(event.target.value as TaskPriority)}
              disabled={submitting}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="task-due">
              Due date <span className="field-optional">Optional</span>
            </label>
            <input
              id="task-due"
              className="input"
              type="datetime-local"
              value={dueAt}
              onChange={(event) => setDueAt(event.target.value)}
              disabled={submitting}
            />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="task-notify-email">
            Notification email <span className="field-optional">Optional</span>
          </label>
          <input
            id="task-notify-email"
            className="input"
            type="email"
            value={notifyEmail}
            onChange={(event) => setNotifyEmail(event.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            disabled={submitting}
          />
          <p className="field-hint">Taskflow emails this address when the task changes.</p>
        </div>

        <div className="modal__actions">
          <button type="button" className="btn" onClick={requestClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {submitting ? (
              <Loader2 className="spin" size={15} aria-hidden="true" />
            ) : (
              <Plus size={15} aria-hidden="true" />
            )}
            {submitting ? "Creating…" : "Create task"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
