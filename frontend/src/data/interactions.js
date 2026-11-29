/**
 * Example interaction data used until the openFDA / RxNorm integration exists.
 * Shared by the Interactions page and the dashboard so both show the same findings.
 */
export const INTERACTIONS = [
  {
    drug1: 'Metformin', drug2: 'Lisinopril',
    severity: 'moderate',
    description: 'Both medications can lower blood pressure. Monitor for excessive hypotension. This combination is often prescribed together but requires monitoring.',
    recommendation: 'Monitor blood pressure regularly. Contact doctor if you experience dizziness or lightheadedness.',
    source: 'OpenFDA',
  },
  {
    drug1: 'Atorvastatin', drug2: 'Vitamin D3',
    severity: 'mild',
    description: 'No clinically significant interaction. Vitamin D may slightly affect cholesterol metabolism.',
    recommendation: 'No action required. Continue as prescribed.',
    source: 'RxNorm',
  },
  {
    drug1: 'Lisinopril', drug2: 'Atorvastatin',
    severity: 'none',
    description: 'No known significant interaction between these medications.',
    recommendation: 'Continue as prescribed.',
    source: 'OpenFDA',
  },
];
