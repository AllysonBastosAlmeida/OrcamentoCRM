export const formatCurrency = (value = 0) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const formatDate = (date) => {
  if (!date) return '--';
  // Datas de calendario (validade, pagamento) nao representam meia-noite UTC.
  const value = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T00:00:00`)
    : new Date(date);
  return Number.isNaN(value.getTime()) ? '--' : value.toLocaleDateString('pt-BR');
};

export const statusBadgeClass = (status) => {
  const normalized = status?.toLowerCase();
  if (normalized === 'aprovado') return 'badge-success';
  if (normalized === 'enviado') return 'badge-info';
  if (normalized === 'concluído' || normalized === 'concluido') return 'badge-complete';
  if (normalized === 'reprovado' || normalized === 'perdido') return 'badge-danger';
  if (normalized === 'aguardando') return 'badge-info';
  if (normalized === 'rascunho') return 'badge-warning';
  return 'badge bg-slate-500/20 text-slate-200';
};
