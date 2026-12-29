import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

// A discount in percent or rupees. `value` is { type: "PERCENT" | "AMOUNT", value: "5" }.
export default function DiscountInput({ id, value, onChange, max }) {
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        className="min-w-0 flex-1"
        type="number"
        step="0.01"
        min="0"
        max={value.type === "PERCENT" ? 100 : max}
        placeholder="0"
        value={value.value}
        onChange={(e) => onChange({ ...value, value: e.target.value })}
      />
      <NativeSelect className="w-24" aria-label="Discount type" value={value.type} onChange={(e) => onChange({ ...value, type: e.target.value })}>
        <option value="PERCENT">%</option>
        <option value="AMOUNT">₹</option>
      </NativeSelect>
    </div>
  );
}
