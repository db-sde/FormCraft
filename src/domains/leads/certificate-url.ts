/** Where a member downloads a response's consent certificate: a PDF,
 * for signed-in members who may see responses. The CSV, Excel and Sheets
 * column (bug list HF-44). */
export function consentCertificateUrl(
  appUrl: string,
  formId: string,
  responseId: string,
): string {
  return `${appUrl}/api/forms/${formId}/responses/${responseId}/consent-certificate?format=pdf`;
}
