export const replaceUpdatedQuote = (quotes, updated) => {
  if (!updated) return quotes;
  let found = false;
  const result = quotes.map(quote => {
    const sameId = updated.id && quote.id === updated.id;
    const samePo = updated.poNumber != null && String(updated.poNumber).trim() !== ''
      && String(quote.poNumber) === String(updated.poNumber);
    if (!sameId && !samePo) return quote;
    found = true;
    return updated;
  });
  return found ? result : [updated, ...quotes];
};
