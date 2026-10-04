// Google's file picker, loaded on demand. The customer picks a spreadsheet
// (or document) in Google's own dialog; with the drive.file scope that pick
// is what grants our app read access to that one file — no sharing step.

declare global {
  interface Window {
    gapi?: any;
    google?: any;
  }
}

const GAPI_SRC = 'https://apis.google.com/js/api.js';
let gapiPromise: Promise<void> | null = null;

const loadGapi = (): Promise<void> => {
  if (window.google?.picker) return Promise.resolve();
  if (gapiPromise) return gapiPromise;
  gapiPromise = new Promise<void>((resolve, reject) => {
    const done = () => window.gapi.load('picker', { callback: () => resolve(), onerror: () => reject(new Error('Google Picker failed to load')) });
    if (window.gapi?.load) return done();
    const s = document.createElement('script');
    s.src = GAPI_SRC;
    s.async = true;
    s.onload = done;
    s.onerror = () => { gapiPromise = null; reject(new Error('Could not load Google Picker')); };
    document.head.appendChild(s);
  });
  return gapiPromise;
};

export interface PickedFile {
  id: string;
  name: string;
  url: string;
  mimeType: string;
}

export type PickerKind = 'spreadsheet' | 'document';

/** Opens the picker; resolves with the chosen file, or null if dismissed. */
export const pickGoogleFile = async (
  { accessToken, apiKey, appId }: { accessToken: string; apiKey: string; appId: string },
  kind: PickerKind,
): Promise<PickedFile | null> => {
  await loadGapi();
  const g = window.google;
  const viewId = kind === 'document' ? g.picker.ViewId.DOCUMENTS : g.picker.ViewId.SPREADSHEETS;
  // Native Google files only: the Sheets/Docs APIs cannot read uploaded
  // .xlsx/.docx, so offering them would only lead to "Google rejected the request".
  const mime = kind === 'document' ? 'application/vnd.google-apps.document' : 'application/vnd.google-apps.spreadsheet';
  const view = new g.picker.DocsView(viewId).setIncludeFolders(true).setMimeTypes(mime).setMode(g.picker.DocsViewMode.LIST);
  return new Promise<PickedFile | null>((resolve) => {
    const builder = new g.picker.PickerBuilder()
      .setOAuthToken(accessToken)
      .addView(view)
      .setTitle(kind === 'document' ? 'Choose a Google Doc' : 'Choose a Google Sheet')
      .setCallback((data: any) => {
        if (data.action === g.picker.Action.PICKED) {
          const f = data.docs?.[0];
          if (f && f.mimeType && f.mimeType !== mime) {
            resolve({ id: '', name: f.name, url: f.url, mimeType: f.mimeType });
            return;
          }
          resolve(f ? { id: f.id, name: f.name, url: f.url, mimeType: f.mimeType } : null);
        } else if (data.action === g.picker.Action.CANCEL) {
          resolve(null);
        }
      });
    if (apiKey) builder.setDeveloperKey(apiKey);
    if (appId) builder.setAppId(appId);
    builder.build().setVisible(true);
  });
};
