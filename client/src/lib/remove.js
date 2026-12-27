import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";

// Asks first, then deletes. Returns true if it was deleted; a refusal from the server is shown as is.
export async function confirmDelete(path, name, note = "") {
  if (!window.confirm(`Delete ${name}? This cannot be undone.${note && ` ${note}`}`)) return false;
  try {
    await api.delete(path);
    toast.success(`${name} deleted`);
    return true;
  } catch (err) {
    toast.error(errorMessage(err));
    return false;
  }
}
