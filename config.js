/*
 * 網站設定
 *
 * gasUrl     ：班級後端 API；保留原欄位名稱以相容既有裝置。
 *              登入與每項操作的權限均由伺服器驗證。
 *              還沒設定時可以先用測試模式（密碼輸入 test）試用。
 * resetHours ：掃地檢查紀錄幾小時後自動清空
 *
 * ⚠ 密碼不要寫在這裡，因為 GitHub 上的檔案所有人都看得到。
 */
window.APP_CONFIG = {
  backend: 'supabase',
  backendRevision: 'supabase-v1',
  previousGasUrls: ['https://script.google.com/macros/s/AKfycbxx3fbtNORxbXP7M0pywVkVNcDi9vKiqggLWVckq6xJlbVOTx9-btsNRDXFgmj749VLFQ/exec'],
  gasUrl: 'https://kshkshnxtpeoetldkzgp.supabase.co/functions/v1/classroom-api',
  resetHours: 20,
};
