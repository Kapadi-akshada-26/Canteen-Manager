import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";

// Asks for a reason, then moves the record to the recycle bin. Returns true if it was deleted;
// a refusal from the server is shown as is.
export async function confirmDelete(path, name, note = "") {
  const reason = window.prompt(`Delete ${name}?${note && ` ${note}`}\n\nThe owner can restore it from Settings. Reason (optional):`);
  if (reason === null) return false;
  try {
    await api.delete(path, { data: { reason } });
    toast.success(`${name} deleted`);
    return true;
  } catch (err) {
    toast.error(errorMessage(err));
    return false;
  }
}
