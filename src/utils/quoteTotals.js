export const computeQuoteTotals = (items = [], discountValue = 0, taxRate = 0, serviceTaxRate = taxRate, legacyTotalAdjustment = 0, materialMarginRate = 0) => {
  let subtotal = 0;
  let taxBeforeDiscount = 0;
  let marginBeforeDiscount = 0;
  for (const item of items) {
    const value = Number(item.price || 0) * Number(item.quantity || 0);
    subtotal += value;
    taxBeforeDiscount += value * Number((item.type === 'servicos' ? serviceTaxRate : taxRate) || 0) / 100;
    if (item.type === 'materiais') {
      marginBeforeDiscount += value * (1 + Number(taxRate || 0) / 100) * Number(materialMarginRate || 0) / 100;
    }
  }
  // Distribui o desconto proporcionalmente entre materiais e servicos.
  const taxValue = subtotal ? taxBeforeDiscount * (subtotal - Number(discountValue || 0)) / subtotal : 0;
  const marginValue = subtotal ? marginBeforeDiscount * (subtotal - Number(discountValue || 0)) / subtotal : 0;
  return { subtotal, taxValue, marginValue, total: subtotal - Number(discountValue || 0) + taxValue + marginValue + Number(legacyTotalAdjustment || 0) };
};
