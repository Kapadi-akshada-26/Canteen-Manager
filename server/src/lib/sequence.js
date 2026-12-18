// Returns the next number for a counter (e.g. "ORD-2026" -> 1, 2, 3...).
// Must be called with a transaction client so the number and the record are saved together.
export async function nextSequence(tx, key) {
  const row = await tx.sequence.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return row.value;
}
