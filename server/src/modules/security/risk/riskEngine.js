const { DEFAULT_WEIGHTS, DEFAULT_THRESHOLDS, ENGINE_STATUS } = require('../../../config/security');

/**
 * Computes weighted risk using ONLY applicable completed engines:
 *   R = Σ(w_i * s_i) / Σ(w_i for applicable completed i)
 *
 * Guarantees:
 * - NOT_APPLICABLE engines are NOT counted as 0.
 * - Missing/FAILED/UNAVAILABLE required engines are NOT treated as safe (returns INDETERMINATE).
 * - Confidence is computed independently from risk score.
 */
function calculateRisk(engineResults, options = {}) {
  const weights = { ...DEFAULT_WEIGHTS, ...(options.weights || {}) };
  const thresholds = { ...DEFAULT_THRESHOLDS, ...(options.thresholds || {}) };
  const requiredEngines = options.requiredEngines || [];

  const moduleScores = {};
  const weightsUsed = {};
  let weightedSum = 0;
  let applicableWeightSum = 0;
  let confidenceWeightedSum = 0;
  let missingRequired = [];

  for (const result of engineResults) {
    const key = result.engine;
    const isRequired = requiredEngines.includes(key);

    if (result.status === ENGINE_STATUS.NOT_APPLICABLE) {
      moduleScores[key] = { status: ENGINE_STATUS.NOT_APPLICABLE, score: null, confidence: null };
      continue;
    }

    if (result.status === ENGINE_STATUS.FAILED || result.status === ENGINE_STATUS.UNAVAILABLE || typeof result.score !== 'number') {
      moduleScores[key] = { status: result.status || ENGINE_STATUS.FAILED, score: null, confidence: 0 };
      if (isRequired) missingRequired.push(key);
      continue;
    }

    const normalizedScore = Math.max(0, Math.min(100, result.score));
    const w = typeof weights[key] === 'number' ? weights[key] : 0;
    moduleScores[key] = {
      status: ENGINE_STATUS.COMPLETED,
      score: normalizedScore,
      confidence: result.confidence ?? 0.8,
      weight: w,
    };

    if (w > 0) {
      weightsUsed[key] = w;
      weightedSum += w * normalizedScore;
      applicableWeightSum += w;
      confidenceWeightedSum += w * (result.confidence ?? 0.8);
    }
  }

  // Also ensure no required engine was completely omitted
  for (const reqKey of requiredEngines) {
    if (!engineResults.some((r) => r.engine === reqKey)) {
      missingRequired.push(reqKey);
    }
  }

  if (missingRequired.length > 0) {
    return {
      overallScore: 0,
      riskLevel: 'INDETERMINATE',
      confidence: 0,
      moduleScores,
      weightsUsed,
      applicableWeightSum: Number(applicableWeightSum.toFixed(4)),
      missingRequired: [...new Set(missingRequired)],
      formula: 'INDETERMINATE (missing required security checks)',
    };
  }

  // Note: Weighted average dilutes a single critical engine hit (e.g., prompt=90, data=0, behavior=0 => 32.7).
  // Preserve weighted average as primary formula AND track peak module score so Decision Engine can escalate/block severe single-engine threats.
  const weightedAvg = applicableWeightSum > 0 ? weightedSum / applicableWeightSum : 0;
  const maxModuleScore = Object.values(moduleScores)
    .filter((m) => m.status === ENGINE_STATUS.COMPLETED && typeof m.score === 'number')
    .reduce((acc, m) => Math.max(acc, m.score), 0);

  // Use effective score: weighted average, floored when a single engine signals High/Critical risk.
  const effectiveScore =
    maxModuleScore >= 80
      ? Math.max(weightedAvg, maxModuleScore * 0.95)
      : maxModuleScore >= 60
      ? Math.max(weightedAvg, maxModuleScore * 0.85)
      : weightedAvg;

  const overallScore = Number(Math.min(100, effectiveScore).toFixed(2));
  const confidence = applicableWeightSum > 0 ? Number((confidenceWeightedSum / applicableWeightSum).toFixed(2)) : 0;

  let riskLevel = 'LOW';
  if (overallScore >= thresholds.criticalMin) riskLevel = 'CRITICAL';
  else if (overallScore > thresholds.mediumMax) riskLevel = 'HIGH';
  else if (overallScore > thresholds.lowMax) riskLevel = 'MEDIUM';

  const terms = Object.entries(weightsUsed)
    .map(([k, w]) => `${w}×${k}(${moduleScores[k].score})`)
    .join(' + ');

  return {
    overallScore,
    weightedAverage: Number(weightedAvg.toFixed(2)),
    maxModuleScore,
    riskLevel,
    confidence,
    moduleScores,
    weightsUsed,
    applicableWeightSum: Number(applicableWeightSum.toFixed(4)),
    missingRequired: [],
    formula: applicableWeightSum > 0 ? `(${terms}) / ${applicableWeightSum.toFixed(2)}` : 'N/A',
  };
}

module.exports = { calculateRisk };
