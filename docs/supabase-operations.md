# ClassroomAPP 雲端維護

網站入口維持 https://autoanima.github.io/ClassroomAPP/ 。正式資料與新上傳檔案改由 Supabase 專案 `kshkshnxtpeoetldkzgp` 保存，前端仍由 GitHub Pages 提供。

## 功能與登入

原有業務規則由 `gas/Code.gs` 產生 `supabase/functions/classroom-api/domain.mjs`，保留導師、幹部、學生與任課教師的驗證與操作權限。修改規則後需執行 `node migration/build-backend.cjs`，執行測試並部署 `classroom-api`。

網站保留原有登入設定與工作流程。更新後會將已知的舊 Google API 網址改為 Supabase API；既有密碼、登入簽章和有效期限沿用。尚未更新的裝置經由原 Apps Script 網址轉接，正式切換後不再寫回舊試算表。

原 Google 大頭照資料夾與外掃試算表的匯入入口仍可使用，透過原 Apps Script 的受保護橋接讀取來源；新產生的業務資料存入 Supabase。

## 私密資料與排程

所有應用資料表啟用 RLS，禁止瀏覽器以匿名或一般 Supabase 帳號直接存取。API 使用原班級登入權限。服務端金鑰不放在前端、GitHub 或文件裡。

照片、假卡與工作表備份存於私人 Storage。假卡須通過原有本人或導師權限驗證；可分享的圖片連結有有效期限。

每小時的值日生與幹部提醒工作由 Supabase Cron 呼叫 API。排程憑證放在 Vault；`app_runtime_state.active=false` 時不執行。

## 備份與復原

原 Google 工作簿、私人設定與原始檔案保留。切換前再建立最後工作簿副本，逐張以 SHA-256 核對型別化儲存格，變動檔案亦核對雜湊。原始工作表另有包含公式、格式與超連結的 gzip 備份。

最後同步會暫停原站寫入與原 Google 排程，等待既有請求結束，再建立快照。核對 Supabase 儲存格及原始工作表後，舊入口先轉接到新 API；伺服器再次核對資料與私人檔案，在同一個資料庫交易中啟用新後端並撤銷暫時匯入權限。即使啟用回應中斷，也會保留轉接並接續確認，避免兩邊同時寫入。

切換後的新資料以 Supabase 為準。若需復原，先暫停新寫入、備份 Supabase 最新資料與檔案，再將切換後變更一起還原；不能直接改回舊網址，否則會漏掉切換後的紀錄。

資料表結構的 SQL 歷程已與託管專案的 migration history 對齊。後續結構變更先建立新 migration，再部署及驗證，避免重新套用既有匯入。

## 驗證

本機測試指令：`node --test tests/*.test.cjs`。正式切換前另執行 `verifyClassroomSupabase`、`verifyClassroomRoles`，最後同步狀態以 `classroomMigrationStatus` 查詢。各函式只記錄結果摘要，不輸出姓名、密碼或登入憑證。

切換後使用 `verifyClassroomCutover` 比對原 Apps Script 入口與 Supabase 的回應；原入口必須回報 Supabase。`verifyClassroomRoles` 只可在切換前執行，避免在正式資料上模擬寫入。`startFinalClassroomSync` 會自動完成核對與切換，不必再手動執行舊版的 `activateClassroomSupabase`。

完整切換結果與數量見 [遷移狀態](../migration/STATUS.md)。
