// "Discount (5%)", or "Discount" when a fixed amount was given
export const discountLabel = ({ discountRate }) => (discountRate === null ? "Discount" : `Discount (${Number(discountRate)}%)`);
