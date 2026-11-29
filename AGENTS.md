# Popup windows

Every popup window in this system must offer minimize, maximize/restore, and close controls. Use `DraggableDialog` (window controls are enabled by default) for new popup windows. Existing custom dialogs use `PopupWindowControls` with their existing close handler. Keep forms mounted when minimizing or restoring so edits are preserved. Opening an image preview must not navigate away from an order or trigger its unsaved-changes prompt.
