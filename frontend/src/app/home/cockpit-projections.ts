import type { FluxoDashboard } from '../os/fluxo/os-fluxo.service';

/** Regressão sobre semanas completas do histórico, com erro retrospectivo em uma semana. */
export function projectCompletions(flow: FluxoDashboard) {
  const history = [...flow.throughput]
    .filter(day => day.dia < flow.geradoEm.slice(0, 10))
    .sort((a, b) => a.dia.localeCompare(b.dia));
  const weeks: number[] = [];
  const starts: number[] = [];
  for (let end = history.length; end >= 7; end -= 7) {
    const week = history.slice(end - 7, end);
    if (Date.parse(week[6].dia) - Date.parse(week[0].dia) !== 6 * 86_400_000) break;
    weeks.unshift(week.reduce((sum, day) => sum + day.concluidas, 0));
    if (week.every(day => day.iniciadas != null)) {
      starts.unshift(week.reduce((sum, day) => sum + (day.iniciadas ?? 0), 0));
    }
  }
  if (weeks.length < 4 || weeks.every(total => total === 0)) return null;

  const forecast = (values: number[]) => {
    const center = (values.length - 1) / 2;
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, _, index) => sum + (index - center) ** 2, 0);
    const slope = values.reduce((sum, value, index) => sum + (index - center) * (value - mean), 0) / variance;
    return Math.max(0, Math.round(mean + slope * (values.length - center)));
  };
  const lastWeek = weeks[weeks.length - 1];
  const nextWeek = forecast(weeks);
  return {
    weeks: weeks.length,
    nextWeek,
    lastWeek,
    validationError: Math.abs(lastWeek - forecast(weeks.slice(0, -1))),
    backlogChange: starts.length === weeks.length ? forecast(starts) - nextWeek : null,
  };
}

/** Prioriza passagens ainda dentro do prazo próximas da meta ou do P90 histórico. */
export function projectStageRisks(flow: FluxoDashboard) {
  const metrics = new Map(flow.etapas.map(metric => [metric.etapa.id, metric]));
  return flow.abertos.flatMap(item => {
    if (!item.etapa || item.tipo !== 'EM_ETAPA' || item.estourado || !item.metaMinutos) return [];
    const metric = metrics.get(item.etapa.id);
    const target = item.metaMinutos * 60;
    const ratio = item.decorridoSeg / target;
    const historicalRisk = !!metric && metric.concluidas >= 10 && (metric.p90Seg ?? 0) > target;
    if (ratio < (historicalRisk ? 0.65 : 0.85)) return [];
    return [{
      id: item.os.id,
      code: item.os.codigo,
      stage: item.etapa.nome,
      remainingMinutes: Math.max(0, Math.ceil((target - item.decorridoSeg) / 60)),
      historicalRisk,
    }];
  }).sort((a, b) => a.remainingMinutes - b.remainingMinutes);
}
