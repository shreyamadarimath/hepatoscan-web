export const METAVIR_STAGES = [
  {
    code: 'F0',
    name: 'No Fibrosis',
    description: 'Healthy liver, no scarring.',
    color: '#10b981',
    bgClass: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    badgeClass: 'bg-emerald-600 text-white',
    recommendation: 'Routine health maintenance and periodic checkups.',
  },
  {
    code: 'F1',
    name: 'Mild Fibrosis',
    description: 'Small scars around blood vessels (portal fibrosis).',
    color: '#84cc16',
    bgClass: 'bg-lime-50 border-lime-200 text-lime-800',
    badgeClass: 'bg-lime-600 text-white',
    recommendation: 'Lifestyle modifications, monitor liver enzymes every 6–12 months.',
  },
  {
    code: 'F2',
    name: 'Significant Fibrosis',
    description: 'Scars spread and start to link (periportal fibrosis).',
    color: '#f59e0b',
    bgClass: 'bg-amber-50 border-amber-200 text-amber-800',
    badgeClass: 'bg-amber-500 text-white',
    recommendation: 'Consult a hepatologist; consider antiviral or targeted therapy.',
  },
  {
    code: 'F3',
    name: 'Severe Fibrosis',
    description: 'Many scar bands, not yet cirrhosis (bridging fibrosis).',
    color: '#f97316',
    bgClass: 'bg-orange-50 border-orange-200 text-orange-800',
    badgeClass: 'bg-orange-600 text-white',
    recommendation: 'Urgent specialist referral and close imaging surveillance.',
  },
  {
    code: 'F4',
    name: 'Cirrhosis',
    description: 'Widespread scarring, hard liver.',
    color: '#ef4444',
    bgClass: 'bg-red-50 border-red-200 text-red-800',
    badgeClass: 'bg-red-600 text-white',
    recommendation: 'Immediate hepatology care; screen for complications and HCC.',
  },
];

export function evaluateVitals(vitals) {
  const hr = Number(vitals.heartRate);
  const spo2 = Number(vitals.spo2);
  const temp = Number(vitals.temperature);
  const [sys, dia] = (vitals.bloodPressure || '').split('/').map(Number);

  return [
    {
      label: 'Heart Rate',
      value: hr ? `${hr} bpm` : '—',
      normalRange: '60–100 bpm',
      status: !hr ? 'missing' : hr < 60 || hr > 100 ? 'abnormal' : 'normal',
    },
    {
      label: 'SpO₂',
      value: spo2 ? `${spo2}%` : '—',
      normalRange: '95–100%',
      status: !spo2 ? 'missing' : spo2 < 95 ? 'abnormal' : 'normal',
    },
    {
      label: 'Temperature',
      value: temp ? `${temp} °C` : '—',
      normalRange: '36.1–37.2 °C',
      status: !temp ? 'missing' : temp < 36.1 || temp > 37.2 ? 'abnormal' : 'normal',
    },
    {
      label: 'Blood Pressure',
      value: sys && dia ? `${sys}/${dia} mmHg` : '—',
      normalRange: '90–120 / 60–80',
      status:
        !sys || !dia
          ? 'missing'
          : sys < 90 || sys > 120 || dia < 60 || dia > 80
          ? 'abnormal'
          : 'normal',
    },
  ];
}

// Calls Flask API if VITE_API_URL is set, otherwise runs a realistic client-side demo
export async function analyzeUltrasound(formData, imageFile) {
  const apiUrl = import.meta.env.VITE_API_URL;

  if (apiUrl) {
    const response = await fetch(`${apiUrl}/predict`, {
      method: 'POST',
      body: formData,
    });
    if (!response.ok) {
      throw new Error('Flask backend returned an error.');
    }
    return await response.json();
  }

  // Simulated delay for demo mode (1.5 seconds)
  await new Promise((resolve) => setTimeout(resolve, 1500));

  // Deterministic pseudo-random stage based on file size + name so it feels consistent
  const seed = (imageFile?.size || 12345) % 100;
  let stageIndex = 0;
  if (seed > 80) stageIndex = 4;
  else if (seed > 60) stageIndex = 3;
  else if (seed > 40) stageIndex = 2;
  else if (seed > 20) stageIndex = 1;
  else stageIndex = 0;

  const probabilities = [0.06, 0.08, 0.09, 0.07, 0.05];
  probabilities[stageIndex] = 0.72;
  const total = probabilities.reduce((a, b) => a + b, 0);
  const normalized = probabilities.map((p) => Number(((p / total) * 100).toFixed(1)));

  return {
    stage: METAVIR_STAGES[stageIndex].code,
    confidence: normalized[stageIndex],
    probabilities: METAVIR_STAGES.map((s, idx) => ({
      stage: s.code,
      probability: normalized[idx],
      fill: s.color,
    })),
    heatmapUrl: null, // In live Flask mode, backend returns base64 or URL Grad-CAM image
    isDemo: true,
  };
}