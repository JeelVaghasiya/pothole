import React, { useEffect, useId, useRef } from 'react';
import { Trash2 } from 'lucide-react';

export default function AdminDeleteDialog({ pothole, onConfirm, onCancel }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const open = Boolean(pothole);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onCancel?.();
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onCancel]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      closedby="any"
      className="w-full max-w-md rounded-3xl shadow-2xl"
    >
      <div className="glass-panel-strong rounded-3xl bg-bg-surface p-6 text-text-primary">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-danger-border bg-danger-subtle text-danger-text">
            <Trash2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="text-lg font-bold text-text-primary">
              Remove Pothole Marker?
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              This will permanently delete <strong>{pothole?.title}</strong> from the driver radar map.
              Consider marking it <em>Resolved</em> instead if you want to keep repair history.
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="min-h-11 cursor-pointer rounded-xl border border-border-default bg-bg-surface px-4 py-2 text-sm font-semibold text-text-primary hover:bg-bg-sunken"
          >
            Keep Marker
          </button>
          <button
            type="button"
            onClick={() => onConfirm(pothole)}
            className="min-h-11 cursor-pointer rounded-xl bg-danger-solid px-4 py-2 text-sm font-semibold text-text-on-danger hover:bg-danger-solid-hover"
          >
            Delete Permanently
          </button>
        </div>
      </div>
    </dialog>
  );
}
