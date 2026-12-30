/**
 * 內掃區檢查 — Google Apps Script 後端
 * ------------------------------------------------------------
 * 1. 建立一份新的 Google 試算表 → 擴充功能 → Apps Script，把這整份貼上。
 * 2. 修改下方 CONFIG（TOKEN 是導師登入網頁的密碼；幹部與學生用自己的身分證字號登入）。
 * 3. 執行一次 setup()（授權後會建立工作表、資料夾與扣分按鈕）。
 * 4. 部署 → 新增部署作業 → 類型「網頁應用程式」
 *      執行身分：我　／　誰可以存取：所有人
 *    複製「網頁應用程式網址」（…/exec）填到網站的 config.js。
 * 修改程式後要「管理部署作業 → 編輯 → 版本：新版本」才會生效。
 *
 * 雲端硬碟「內掃檢查」資料夾：
 *   名單試算表（檔名含「名單」）：需有「姓名」欄，可有「科別」「座號」「身分證字號」
 *   排名試算表（檔名含「排名」或「成績」）：需有「名次」欄，以及「科別、座號、姓名」，可有「身分證字號」
 *   大頭照／：檔名用座號，例如 料05.jpg（也可以從網頁上傳）
 *
 * 學生的身分證字號只在這裡比對（存成雜湊值），不會傳回網頁，也不會出現在 GitHub 上。
 */
const CONFIG = {
  TOKEN: '請改成你的密碼',              // 導師的登入密碼（只改你 Apps Script 裡的這份，不要改 GitHub 上的）
  SHEET_ID: '',                        // 留空 = 使用這份試算表（綁定在試算表上的腳本）
  FOLDER_NAME: '商一甲 APP 專用',        // 雲端硬碟資料夾：排名、大頭照、檢查照片（改名沒關係，程式記得資料夾代號）
  CLASS_NAME: '商一甲',
  ROSTER_SHEET: '學生/幹部名單',            // 這份試算表裡的全班名單＋幹部職位（科別、座號、姓名、職位…、身分證字號）
  FACE_FOLDER_ID: '',                  // 大頭照資料夾代號（也可以在網頁「座位 → 交換位置 → 大頭照資料夾」貼連結設定）
  FACE_FOLDER: '大頭照',
  PHOTO_FOLDER: '內掃檢查',            // 掃地檢查照片（每天的都放在一起）
  SHARE_PHOTOS: true,                  // 掃地檢查照片設為「知道連結的人可檢視」（大頭照不會公開分享）
  TIMEZONE: 'Asia/Taipei',
  SESSION_DAYS: 30,                    // 學生、幹部登入後幾天內有效（試算表選單「內掃檢查 → 讓所有人重新登入」可以提早全部失效）
  TEACHER_NAME: '導師',
  GUEST_CODE: '',                      // 任課老師登入碼：請改在 App「設定 → 任課老師登入碼」設定（重新貼上程式也不會不見）；這裡只有在 App 從來沒設定過時才會用到
  TEACHER_PHOTO: '',                   // 導師大頭照的檔名（不含 .png），放在大頭照資料夾；只有在座位表點「講桌／講台」時才會顯示
  OUTDOOR_SHEET_ID: '',                // 舊的「外掃區檢查」App 試算表 ID：只用來第一次匯入外掃工作分配，以及選單「同步到外掃 App」
  SITE_URL: 'https://autoanima.github.io/ClassroomAPP/',   // 網站網址（讀取內建配件清單 assets/acc/catalog.json）
  ACC_FOLDER: '配件',                 // 「內掃檢查」資料夾裡放配件 PNG 的子資料夾；檔名「名稱_價格.png」
  ACC_DEFAULT_PRICE: 3,               // 檔名沒寫價格時的價格
  ACC_DAYS: 10,                       // 配件有效天數（從購買當天算起，週末、假日都算）
  STEAL_PRICE: 10,                    // 竊盜卡：奪取別人的配件
  FIREWORK_PRICE: 1,                  // 煙火：放在某位同學的座位上，大家下次打開 App 時會看到
  SWAP_PRICE: 100,                    // 交換位置卡：和另一位同學強制對調座位
  RANK_CARD_LIMITS: { 多: 2, 料: 3 }, // 各科段考科內名次：多媒前二、資料前三，各一張；每學期每次段考只發一次
  TRANSFER_PRICE: 20,                 // 抽籤轉移卡：設定替身，抽籤抽到自己時由替身上場（次數不限）
  TRANSFER_DAYS: 10,                  // 抽籤轉移卡有效天數
  WEATHER_PRICE: 5,                   // 小太陽卡／小雨傘卡：放在某位同學的座位上方
  WEATHER_DAYS: 5,                    // 小太陽卡／小雨傘卡有效天數（從購買當天算起，週末、假日都算）
  SURE_PRICE: 30,                     // 抽籤必中卡：指定一位同學，下一次抽籤第一位一定是他（只有一次）
  SWAP_BAN_MINUS: 10,
  LEAVE_LATE_DAYS: 3,                 // 請假：登記後超過 3 天還沒上傳假卡＝逾期（自動提醒、標紅色）
  LEAVE_LATE_PER: 0.1,                // 逾期後每一天扣 0.1 分（上傳假卡就停止）
  HW_LATE_PER: 0.2,                   // 繳交追蹤：超過截止沒交，每一天扣 0.2 分（交了就停止；截止後 1 小時也算 1 天）
  ABSENT_PER: 0.1,                    // 掃地檢查「未出席」：另外扣 0.1 分（「不好」照扣分統計 B3 的分數扣）
  PENALTY_PER: 2,                     // 每被扣 2 分，商店點數減 1 點（最少扣到 0 點，不會變負的）
  PENALTY_FROM: '2026/09/26',         // 這天以後的扣分才會扣點數（之前的不算）
  DRAW_BOOST: 0.1,                    // 抽籤加權：每被扣 1 分，被抽中的機率增加 10%
  DRAW_BOOST_TIMES: 3,                // 加權持續接下來的 3 次抽籤
  RANK_POINT_WEIGHT: 1,               // 班名次＝段考表現＋那段期間的加扣分：加扣分 1 分＝百分比 1 個百分點（例如 +3 分≈往前 3%）                 // 「加扣分紀錄」被扣的分數加起來超過這個數，就不能用交換位置卡
  CREATE_PRICE: 20,                   // 創造卡：同學上傳 PNG 變成新商品，預設售價（可以自己改 1–100）
  CREATE_PER_DAY: 3,                  // 每人每天最多創造幾個商品
  FIREWORK_DAYS: 3,                   // 煙火幾天內還會放給還沒看過的人
};

const SHEET_RECORDS = '檢查紀錄';
const HEAD_RECORDS = ['日期', '處所', '負責同學', '說明', '照片', '檢查人', '紀錄編號', '狀態'];
const COL_PHOTO = 5, COL_KEY = 7;
const SHEET_SCORE = '扣分統計';
const SCORE_START_ROW = 10;
const SHEET_ROSTER = '工作分配';
const HEAD_ROSTER = ['代號', '工作內容', '負責人1', '負責人2'];
const SHEET_OUT = '外掃工作分配';     // 外掃區的工作分配（以這個 App 為主）
const SHEET_SEATS = '座位表';
const HEAD_SEATS = ['座位', '排', '個', '同學'];
const SHEET_DUTY = '值日生';           // 班長、副班長每天登記的值日生（兩位）
const HEAD_DUTY = ['日期', '值日生1', '值日生2', '值日生3', '值日生4', '登記人', '登記時間'];
const SHEET_BOX = '禮物盒';              // 導師、班長、副班長每週一個驚喜盒（圖片存在「禮物盒」資料夾）
const HEAD_BOX = ['時間', '放禮物的人', '圖片', '編號', '週次'];
const SHEET_BOXOPEN = '禮物盒開啟';
const HEAD_BOXOPEN = ['時間', '同學', '禮物盒編號', '得到'];
const BOX_DAYS = 7;
const SHEET_LUNCH = '訂便當';            // 每週一開放登記，週五中午 12 點截止（登記的是下一週的便當）
const HEAD_LUNCH = ['週次', '同學', '要不要', '登記時間', '已繳費', '繳費登記'];
const LUNCH_BOT = '🍱 訂便當小幫手';
const GIFT_BOT = '🎁 禮物通知';       // 有人送你配件、道具卡時的通知信
const SHEET_DRAW = '抽籤紀錄';          // 大家都看得到最近的抽籤結果；「清空」只是從 App 上藏起來，試算表保留
const HEAD_DRAW = ['時間', '抽籤人', '結果', '抽籤卡事件', '編號'];
const DRAW_DAYS = 30;
const SHEET_FUND = '班費收支';          // 總務登記；刪除只做標記
const HEAD_FUND = ['日期', '品項', '收支', '金額', '說明', '登記人', '登記時間', '編號', '狀態', '收據'];   // 收據：雲端硬碟「班費收據」資料夾的檔案代號（逗號分隔）
const RECEIPT_MAX = 5;
const SHEET_PACK = '紅包';              // 發紅包活動：發起、連署、發放都留紀錄
const HEAD_PACK = ['發起時間', '發起人', '原因', '每人點數', '連署', '狀態', '發放時間', '編號', '發放人數'];
const PACK_MAX = 20;                    // 每人最多發幾點
const SHEET_MAIL = '飛鴿傳書';         // 站內信：3 天後在 App 上消失（紀錄留在試算表，導師看得到）
const HEAD_MAIL = ['時間', '寄件人', '收件人', '內容', '編號', '收件人刪除'];
const MAIL_DAYS = 3, MAIL_PER_DAY = 10;
const SHEET_BOARD = '公布欄';          // 導師、幹部的留言（例如作業）；刪除只做標記，紀錄保留
const HEAD_BOARD = ['時間', '內容', '發布人', '編號', '狀態', '修改紀錄', '圖片'];
const BOARD_DAYS = 14;
const SHEET_CARDS = '道具卡';          // 免費道具卡的發放紀錄（各科段考獎勵）
const HEAD_CARDS = ['時間', '同學', '卡片', '張數', '來源'];
const SHEET_DEFSEAT = '預設座位';    // 導師按「把目前座位存成預設」存的（只存座號）
const HEAD_DEFSEAT = ['座位', '座號'];
const SHEET_SELLOG = '選位紀錄';
const HEAD_SELLOG = ['套用時間', '順序', '名次', '同學', '座位', '方式', '排名來源'];

const SHEET_INV = '配件';
const HEAD_INV = ['編號', '擁有者', '配件', '名稱', '價格', '購買人', '購買時間', '到期日', '備註'];
const SHEET_SPEND = '點數使用';
const HEAD_SPEND = ['時間', '同學', '點數', '用途', '對象', '說明', '編號'];
const SHEET_DECO = '大頭照裝飾';
const HEAD_DECO = ['同學', '裝飾', '更新時間'];
const SHEET_POINTS = '加扣分紀錄';
const HEAD_POINTS = ['日期', '同學', '分數', '類別', '理由', '登記人', '登記時間', '編號'];

// 學生（身分證字號登入）可以用的動作
const SHOP_OK = { studentSnapshot:1, homeworkCollection:1, sellItem: 1, giftCard: 1, shopState: 1, accImages: 1, buyAcc: 1, giftAcc: 1, saveDeco: 1, stealAcc: 1, buyFirework: 1, swapSeatCard: 1, createAcc: 1, delAcc: 1, buyDrawCard: 1, buyWeather: 1 };
const STUDENT_OK = Object.assign({ getLunchHistory: 1, setLunchRecipient: 1, classControl: 1, rankOrder: 1, buyIncubator: 1, useIncubator: 1, weeklySelfPoint: 1, boardPrefs: 1, setBoardPref: 1, cleanLeaves: 1, rideLook: 1, rideImage: 1, petRide: 1, buyRide: 1, giftRide: 1, getTimetable: 1, postCourse: 1, delCoursePost: 1, petIncubate: 1, delMail: 1, petAllot: 1, getPets: 1, magicPetCan: 1, feedPet: 1, petLook: 1, petImage: 1, checkHistory: 1, getCheckLive: 1, postAppeal: 1, getCheckins: 1, checkin: 1, pointsBoard: 1, delLeaveCard: 1, getHomework: 1, saveHomework: 1, delHomework: 1, markHomework: 1, remindHomework: 1, setLunchAdj: 1, arenaState: 1, arenaChallenge: 1, arenaRespond: 1, arenaReady: 1, arenaProgress: 1, getLeave: 1, addLeave: 1, editLeave: 1, leaveCard: 1, getLeaveCard: 1, cancelLeave: 1, giftBoxImage: 1, getFundReceipt: 1, investState: 1, investOrder: 1, investCancel: 1, getFaceHD: 1, getGiftBoxes: 1, openGiftBox: 1, getLunch: 1, setLunch: 1, getDrawLog: 1, getFund: 1, getMail: 1, sendMail: 1, rankInfo: 1, getBoardImage: 1, getBoard: 1, getDuty: 1, setDuty: 1, getRoster: 1, getSeats: 1, getFaces: 1, stuState: 1, stuWish: 1, stuPick: 1 }, SHOP_OK);
// 幹部（自己的身分證字號登入）可以用的動作；環保股長另外可以做掃地檢查
const CADRE_OK = Object.assign({ getLunchHistory: 1, setLunchRecipient: 1, classControl: 1, buyIncubator: 1, useIncubator: 1, weeklySelfPoint: 1, boardPrefs: 1, setBoardPref: 1, cleanLeaves: 1, rideLook: 1, rideImage: 1, petRide: 1, buyRide: 1, giftRide: 1, getTimetable: 1, postCourse: 1, delCoursePost: 1, petIncubate: 1, lunchChange: 1, delMail: 1, petAllot: 1, getPets: 1, magicPetCan: 1, feedPet: 1, petLook: 1, petImage: 1, checkHistory: 1, getCheckLive: 1, postAppeal: 1, getCheckins: 1, checkin: 1, pointsBoard: 1, delLeaveCard: 1, getHomework: 1, saveHomework: 1, delHomework: 1, markHomework: 1, remindHomework: 1, setLunchAdj: 1, arenaState: 1, arenaChallenge: 1, arenaRespond: 1, arenaReady: 1, arenaProgress: 1, getLeave: 1, addLeave: 1, editLeave: 1, leaveCard: 1, getLeaveCard: 1, cancelLeave: 1, giftBoxImage: 1, getFundReceipt: 1, addFundReceipt: 1, investState: 1, investOrder: 1, investCancel: 1, getFaceHD: 1, getGiftBoxes: 1, openGiftBox: 1, createGiftBox: 1, getLunch: 1, setLunch: 1, setLunchPaid: 1, getDrawLog: 1, addDrawLog: 1, getFund: 1, addFund: 1, delFund: 1, getPacks: 1, startPack: 1, signPack: 1, cancelPack: 1, getMail: 1, sendMail: 1, editPost: 1, rankInfo: 1, rankOrder: 1, saveSeats: 1, saveDefaultSeats: 1, getBoardImage: 1, getBoard: 1, addPost: 1, delPost: 1, saveRoster: 1, getDuty: 1, setDuty: 1, getDrawFx: 1, drawUsed: 1, ping: 1, getRoster: 1, getStudents: 1, getSeats: 1, getFaces: 1, selState: 1, addPoints: 1, getPoints: 1, delPoints: 1 }, SHOP_OK);
// 任課老師（不用密碼）：只能抽籤、看座位表
const GUEST_OK = { boardPrefs: 1, setBoardPref: 1, cleanLeaves: 1, rideImage: 1, getTimetable: 1, getPets: 1, petImage: 1, getFaceHD: 1, getGiftBoxes: 1, openGiftBox: 1, getDrawLog: 1, addDrawLog: 1, rankInfo: 1, getBoardImage: 1, getBoard: 1, ping: 1, getRoster: 1, getStudents: 1, getSeats: 1, getFaces: 1, accImages: 1, getDrawFx: 1, drawUsed: 1, getDuty: 1 };
const CHECKER_OK = { cleanLeaves: 1, notifyCheck: 1, saveRecords: 1, uploadPhoto: 1, getCheckLive: 1, setCheckLive: 1 };
const MONITOR_OK = { addDrawLog: 1, getDrawFx: 1, drawUsed: 1 };   // 用學生身分登入的班長、副班長：可以抽籤

function installDutyScheduleV2() {
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'dutyTickV2')) ScriptApp.newTrigger('dutyTickV2').timeBased().everyHours(1).create();
  dutyTickV2();
}

function doGet() {
  return json({ ok: true, msg: '內掃區檢查 API 運作中' });
}

const normPw = x => String(x || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase(); // 不分大小寫、全形半形

function doPost(e) {
  try{
    const request=JSON.parse(e.postData.contents);
    if(['_bridgeFaceFolder','_bridgeFaceFile','_bridgeWorkbook'].includes(request.action))return json(googleFaceBridge(request));
  }catch(error){return json({ok:false,error:String(error&&error.message||error)});}
  const props=PropertiesService.getScriptProperties();
  const target=props.getProperty('SUPABASE_ACTIVE_API_URL');
  if(target){
    try{
      const response=UrlFetchApp.fetch(target,{method:'post',contentType:'application/json',payload:e.postData.contents,muteHttpExceptions:true});
      return json(JSON.parse(response.getContentText()));
    }catch(error){return json({ok:false,error:'雲端服務暫時無法連線，請稍後重試。',code:'cloud'});}
  }
  if(Number(props.getProperty('MIGRATION_FREEZE_UNTIL')||0)>Date.now())
    return json({ok:false,error:'系統正在進行資料同步，請稍候再試。',code:'maintenance'});
  return legacyDoPost(e);
}

/** Optional Google Drive portrait import remains available after migration. */
function googleFaceBridge(request){
  if(!request.bridgeToken||normPw(request.bridgeToken)!==normPw(CONFIG.TOKEN))throw new Error('沒有權限');
  if(request.action==='_bridgeWorkbook'){
    const id=String(request.book||'');if(!/^[\w-]{20,}$/.test(id))throw new Error('試算表代號不正確');
    const book=SpreadsheetApp.openById(id);let cells=0;
    const sheets=book.getSheets().map(sh=>{
      const range=sh.getDataRange(),values=range.getValues();cells+=values.length*values[0].length;
      if(cells>200000)throw new Error('資料量太大，請使用班級專用工作表');
      return{id:id+':'+sh.getSheetId(),book_id:id,source_sheet_id:sh.getSheetId(),name:sh.getName(),values:values.map(r=>r.map(v=>v instanceof Date?{$type:'date',value:v.toISOString()}:v))};
    });
    return{ok:true,book:{id:id,name:book.getName(),timezone:book.getSpreadsheetTimeZone()},sheets:sheets};
  }
  const id=String(request.folder||'');if(!/^[\w-]{20,}$/.test(id))throw new Error('資料夾代號不正確');
  const folder=DriveApp.getFolderById(id);
  if(request.action==='_bridgeFaceFolder'){
    const files=[],iterator=folder.getFiles();
    while(iterator.hasNext()){
      const f=iterator.next();if(!/^image\//.test(f.getMimeType()))continue;
      files.push({id:f.getId(),folder_id:id,name:f.getName(),mime:f.getMimeType(),bytes:f.getSize(),source_modified_at:f.getLastUpdated().toISOString(),trashed:false});
      if(files.length>2000)throw new Error('圖片數量過多，請使用專用大頭照資料夾');
    }
    const parents=folder.getParents();
    return{ok:true,folder:{id:id,name:folder.getName(),parent_id:parents.hasNext()?parents.next().getId():null},files:files};
  }
  const file=DriveApp.getFileById(String(request.file||'')),parents=file.getParents();let belongs=false;
  while(parents.hasNext())if(parents.next().getId()===id)belongs=true;
  if(!belongs||!/^image\//.test(file.getMimeType()))throw new Error('不是此資料夾的圖片');
  const blob=request.thumbnail?(file.getThumbnail()||file.getBlob()):file.getBlob(),bytes=blob.getBytes();
  if(bytes.length>8*1024*1024)throw new Error('圖片太大，請先壓縮後再匯入');
  return{ok:true,mime:blob.getContentType(),data:Utilities.base64Encode(bytes)};
}

function legacyDoPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    if (req.action === 'stuLogin') return json(stuLogin(req.idno));
    if (req.action === 'staffLogin') return json(staffLogin(req.pw));
    if (req.action === 'login') return json(unifiedLogin(req.pw));
    if (req.action === 'guestLogin') return json(guestLogin(req.code));
    const auth = authorizeRequest(req);
    if(!auth.ok)return json(auth);
    const who = auth.who;
    switch (req.action) {
      case 'studentSnapshot': return json(studentSnapshot(who, req.key));
      case 'ping': return json(ping());
      case 'getRoster': return json({ ok: true, roster: rosterWithOutdoor(), grade: PropertiesService.getScriptProperties().getProperty('CLASS_GRADE') || '' });
      case 'getLeave': return json(getLeave(who));
      case 'homeworkCollection': return json(homeworkCollection(who, req));
      case 'resetHomeworkTerm': return json(resetHomeworkTerm(who));
      case 'getHomework': return json(getHomework(who));
      case 'saveHomework': return json(saveHomework(who, req.item || {}));
      case 'delHomework': return json(delHomework(who, req.id));
      case 'markHomework': return json(markHomework(who, req.id, req.changes || {}));
      case 'remindHomework': return json(remindHomework(who, req.id));
      case 'arenaState': return json(arenaState(who));
      case 'arenaChallenge': return json(arenaChallenge(who, req.to, String(req.subj || '')));
      case 'arenaRespond': return json(arenaRespond(who, req.id, String(req.act || '')));
      case 'arenaReady': return json(arenaReady(who, req.id));
      case 'arenaProgress': return json(arenaProgress(who, String(req.id || ''), req.n, req.ms, req.done));
      case 'addLeave': return json(addLeave(who, req.row || {}));
      case 'leaveCard': return json(leaveCard(who, String(req.id || ''), req.data));
      case 'getLeaveCard': return json(getLeaveCard(who, req.fid));
      case 'delLeaveCard': return json(delLeaveCard(who, String(req.id || ''), String(req.fid || '')));
      case 'setLeaveStatus':
        if (Array.isArray(req.ids)) { req.ids.forEach(id => setLeaveStatus(who, String(id), String(req.status || ''), req.reply, true)); return json(getLeave(who)); }
        return json(setLeaveStatus(who, String(req.id || ''), String(req.status || ''), req.reply));
      case 'cancelLeave':
        if (Array.isArray(req.ids) && who.teacher) { req.ids.forEach(id => cancelLeave(who, String(id), true)); return json(getLeave(who)); }
        return json(cancelLeave(who, String(req.id || '')));
      case 'remindLeaveCard': return json(remindLeaveCard(who, String(req.id || '')));
      case 'editLeave': return json(editLeave(who, String(req.id || ''), req.row || {}));
      case 'setLeaveParentContact': return json(setLeaveParentContact(who, String(req.id || ''), req.contacted));
      case 'setLeaveRules': return json(setLeaveRules(who, req.text));
      case 'getGuestCode':   // 導師在設定頁看／改任課老師登入碼
        if (!who.teacher) throw new Error('只有導師可以看登入碼');
        return json({ ok: true, code: guestCode() });
      case 'setGuestCode':
        if (!who.teacher) throw new Error('只有導師可以改登入碼');
        return json(setGuestCode(req.code));
      case 'setGrade': {   // 導師改「商?甲」的年級（1、2、3；空白＝?）
        if (!who.teacher) throw new Error('只有導師可以改年級');
        const g = String(req.grade || '');
        if (!/^[123]?$/.test(g)) throw new Error('年級要是 1、2、3');
        PropertiesService.getScriptProperties().setProperty('CLASS_GRADE', g);
        return json({ ok: true, grade: g });
      }
      case 'saveRoster':
        if (!who.teacher && !canEditRoster(who.key)) throw new Error('只有導師、班長、副班長、環保股長可以修改工作分配');
        if (!who.teacher && req.roster) req.roster.inspectors = getRoster().inspectors; // 幹部名單只有導師能改
        return json(saveRoster(req.roster || {}, who, req));
      case 'setOutdoorSheet': return json(setOutdoorSheet(req.url));
      case 'getStudents': return json(getStudents());
      case 'saveRecords': return json(saveRecords((req.rows || []).map(r => Object.assign(r, { inspector: who.key }))));
      case 'uploadPhoto': return json(uploadPhoto(req));
      case 'getCheckins': return json(getCheckins(req.date));
      case 'checkin': return json(checkin(who, req.unit, req.place, !!req.clean));
      case 'notifyCheck': return json(notifyCheck(who, req.list));
      case 'postAppeal': return json(postAppeal(who, req.unit, req.place, req.text, req.to));
      case 'getCheckLive': return json(getCheckLive(req.date));
      case 'cleanLeaves': return json(cleanLeaves(req.date));
      case 'checkHistory': return json(checkHistory(who, req.owners || []));
      case 'setCheckLive': return json(setCheckLive(who, req.date, req.rows || []));
      case 'addPoints': return json(addPoints(req.rows || [], who));
      case 'getPoints': return json({ ok: true, rows: getPoints(req.days, who) });
      case 'getPets': return json(getPets(who));
      case 'getTimetable': return json(getTimetable());
      case 'setTimetable': return json(setTimetable(who, req.tt || {}));
      case 'setCourseHelpers': return json(setCourseHelpers(who, req.course, req.keys));
      case 'postCourse': return json(postCourse(who, req.course, req.text));
      case 'delCoursePost': return json(delCoursePost(who, req.id));
      case 'magicPetCan': return json(magicPetCan(who, req.id));
      case 'feedPet': return json(feedPet(who, req.id));
      case 'petRide': return json(petRide(who, req.id, req.ride));
      case 'rideLook': return json(rideLook(who, String(req.kind || ''), req.data, req.owner));
      case 'rideImage': return json(rideImage(req.id));
      case 'rideRemove': return json(rideRemove(who, req.owner, String(req.kind || '')));
      case 'buyRide': return json(buyRide(who, String(req.kind || '')));
      case 'giftRide': return json(giftRide(who, String(req.kind || ''), String(req.to || '')));
      case 'petLook': return json(petLook(who, req.id, req.name, req.data));
      case 'petImage': return json(petImage(req.id));
      case 'petAllot': return json(petAllot(who, req.owner, req.plan || {}));
      case 'petDelete': return json(petDelete(who, req.id));
      case 'petIncubate': return json(petIncubate(who, req.ids || req.id));
      case 'pointsBoard': return json(pointsBoard(who));
      case 'delPoints': return json(delPoints(req.id, who));
      case 'buyIncubator': return json(buyIncubator(who));
      case 'useIncubator': return json(useIncubator(who, String(req.id || '')));
      case 'weeklySelfPoint': return json(weeklySelfPoint(who));
      case 'boardPrefs': return json(boardPrefs(who));
      case 'setBoardPref': return json(setBoardPref(who, String(req.id || ''), !!req.hidden));
      case 'classControl': return json(classControl(who, req.command || {}));
      case 'shopState': return json(shopState(who));
      case 'sellItem': return json(sellItem(who,req.type,req.id));
      case 'accImages': return json(accImages(req.have || {}, req.want));
      case 'buyAcc': return json(buyAcc(who, String(req.acc || '')));
      case 'giftAcc': return json(giftAcc(who, String(req.inv || ''), String(req.to || '')));
      case 'saveDeco': return json(saveDeco(who, req.layers || []));
      case 'stealAcc': return json(stealAcc(who, String(req.inv || '')));
      case 'buyFirework': return json(buyFirework(who, String(req.to || '')));
      case 'swapSeatCard': return json(swapSeatCard(who, String(req.to || '')));
      case 'createAcc': return json(createAcc(who, req.name, req.price, req.data));
      case 'getGiftBoxes': return json({ ok: true, boxes: getGiftBoxes(who), canMake: canMakeBox(who) });
      case 'openGiftBox': return json(openGiftBox(who, String(req.id || ''), !!req.noImg));
      case 'giftBoxImage': return json(giftBoxImage(String(req.id || '')));
      case 'createGiftBox': return json(createGiftBox(who, req.data));
      case 'setLunchRecipient': return json(setLunchRecipient(who, req.key));
      case 'getLunchHistory': return json(getLunchHistory(who));
      case 'getFeatureNotes': return json(getFeatureNotes(who));
      case 'saveFeatureNote': return json(saveFeatureNote(who,req));
      case 'getLunch': return json(getLunch(who));
      case 'setLunch': return json(setLunch(who, String(req.choice || '')));
      case 'setLunchAdj': return json(setLunchAdj(who, req.early, req.days));
      case 'setLunchPaid': return json(setLunchPaid(who, String(req.key || ''), !!req.paid));
      case 'lunchChange': return json(lunchChange(who, req.key, req.amount, req.kind, req.note, !!req.paid));
      case 'getDrawLog': return json({ ok: true, log: getDrawLog() });
      case 'addDrawLog': return json({ ok: true, log: addDrawLog(who, req.k || [], req.fx || []) });
      case 'clearDrawLog': PropertiesService.getScriptProperties().setProperty('DRAW_CLEAR_AT', String(Date.now())); return json({ ok: true, log: [] });
      case 'getFund': return json(getFund());
      case 'addFund': return json(addFund(who, req.row || {}));
      case 'delFund': return json(delFund(who, String(req.id || '')));
      case 'addFundReceipt': return json(addFundReceipt(who, String(req.id || ''), req.data));
      case 'getFundReceipt': return json(getFundReceipt(req.fid));
      case 'getPacks': return json({ ok: true, packs: getPacks() });
      case 'startPack': return json({ ok: true, packs: startPack(who, req.reason, req.points) });
      case 'signPack': return json({ ok: true, packs: signPack(who, String(req.id || '')) });
      case 'cancelPack': return json({ ok: true, packs: cancelPack(who, String(req.id || '')) });
      case 'getMail': return json({ ok: true, mails: getMail(who) });
      case 'sendMail': return json(sendMail(who, String(req.to || ''), req.text));
      case 'delMail': return json(delMail(who, req.id));
      case 'getBoard': return json({ ok: true, posts: getBoard(who) });
      case 'getBoardImage': return json(getBoardImage(who, String(req.id || '')));
      case 'addPost': return json({ ok: true, posts: addPost(who, req.text, req.image) });
      case 'editPost': return json({ ok: true, posts: editPost(who, String(req.id || ''), req.text) });
      case 'delPost': return json({ ok: true, posts: delPost(who, String(req.id || '')) });
      case 'getDuty': return json({ ok: true, duty: dutyStateV2(who).today });
      case 'setDuty': return json({ ok: true, duty: dutyChangeV2(who, { act: 'set', list: req.list || [] }).today });
      case 'saveCadres': return json(saveCadres(req.pairs || []));
      case 'giftCard': return json(giftCard(who, String(req.card || ''), String(req.to || '')));
      case 'buyWeather': return json(buyWeather(who, String(req.kind || ''), String(req.to || '')));
      case 'buyDrawCard': return json(buyDrawCard(who, String(req.kind || ''), String(req.to || '')));
      case 'getDrawFx': return json(Object.assign({ ok: true }, drawFx()));
      case 'drawUsed': return json(drawUsed(String(req.id || '')));
      case 'delAcc': return json(delAcc(who, String(req.acc || ''), req.mode === 'remove'));
      case 'getSeats': return json(who.teacher ? { ok: true, seats: getSeats(), defaults: getDefaultSeats() } : { ok: true, seats: getSeats() });
      case 'saveDefaultSeats':
        if (!who.teacher && !isMonitor(who.key)) throw new Error('只有導師、班長、副班長可以儲存座位');
        return json({ ok: true, defaults: saveDefaultSeats(req.seats || {}) });
      case 'saveSeats':
        if (!who.teacher && !isMonitor(who.key)) throw new Error('只有導師、班長、副班長可以儲存座位');
        return json({ ok: true, seats: saveSeats(req.seats || {}) });
      case 'rankOrder': return json(rankOrder(who, req.exam));
      case 'rankInfo': return json({ ok: true, url: rankSheetUrl(), weight: CONFIG.RANK_POINT_WEIGHT, has: (() => { const R = examRanks(); return R ? R.per.map(p => Object.keys(p.rank).length > 0) : [false, false, false]; })(),
        up: who.teacher ? examUploads().map(u => Object.fromEntries(Object.keys(u).map(d => [d, { n: Object.keys(u[d].rows).length, t: u[d].t, file: u[d].file }]))) : null, cuts: examCuts() });
      case 'examUpload': return json(examUpload(who, req.exam, req.dept, req.rows || [], req.file));
      case 'getFaces': return json(getFaces(req.have || {},who.role==='G'));
      case 'getFaceHD': return json(getFaceHD(String(req.code || '')));
      case 'investState': return json(investState(who));
      case 'investOrder': return json(investOrder(who, req.order || {}));
      case 'investCancel': return json(investCancel(who, String(req.id || '')));
      case 'uploadFace': return json(uploadFace(req.code, req.data));
      case 'setFaceFolder': return json(setFaceFolder(req.url));
      case 'selState': case 'selLoad': case 'selCmd':
        if (!who.teacher) throw new Error('只有導師可以管理線上選位');
        return json(req.action === 'selState' ? selState(req.v) : req.action === 'selLoad' ? selLoad(who, req) : selCmd(req.cmd));
      case 'stuState': case 'stuPick':
        if (who.teacher || who.role === 'G') throw new Error('請以同學帳號進入線上選位');
        if (req.action === 'stuState') return json(stuState(who.key, req.v));
        return json(stuMutate(who.key, (S, now) => {
          if (req.round !== S.loadedAt) throw new Error('選位輪次已變更，請重新確認');
          SelEngine.pick(S, who.key, String(req.seat || ''), now);
        }));
      default: return json({ ok: false, error: '未知的動作：' + req.action });
    }
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  }
}

/** 第一次使用（或更新程式後）手動執行一次：建立工作表、資料夾、扣分統計與按鈕 */
function setup() {
  getRecordsSheet();
  getSheet(SHEET_ROSTER, HEAD_ROSTER);
  getSheet(SHEET_SEATS, HEAD_SEATS);
  getOutdoor();
  getSheet(SHEET_SELLOG, HEAD_SELLOG);
  getSheet(SHEET_POINTS, HEAD_POINTS);
  getSheet(SHEET_INV, HEAD_INV);
  getSheet(SHEET_DECO, HEAD_DECO);
  getSheet(SHEET_SPEND, HEAD_SPEND);
  accFolder();
  photoFolder();
  ensureScoreSheet(true);
  computeScores();
  setupFeatureUpdates();
  const folder = getRootFolder();
  getFaceFolder();
  Logger.log('完成！資料夾：' + folder.getUrl());
}

/** 試算表選單 */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('內掃檢查')
    .addItem('計算扣分', 'computeScores')
    .addItem('段考排名', 'showExamRank')
    .addItem('重置扣分統計', 'resetScores')
    .addItem('重新設定段考結算時間', 'resetExamCuts')
    .addItem('清除導師測試的道具', 'clearTeacherTestItems')
    .addItem('檢查名單與排名（身分證字號）', 'checkPeople')
    .addItem('讓所有人重新登入', 'resetSessions')
    .addSeparator()
    .addItem('外掃工作分配：同步到舊的外掃 App', 'pushOutdoorToOldApp')
    .addItem('外掃工作分配：從舊的外掃 App 重新匯入（會覆蓋這裡的）', 'importOutdoorFromOldApp')
    .addToUi();
}

/** 手機上的 Google 試算表 App 按不到圖片按鈕，所以也可以勾選「扣分統計」B6 的方塊來計算 */
function onEdit(e) {
  const r = e && e.range;
  if (!r || r.getSheet().getName() !== SHEET_SCORE || r.getA1Notation() !== 'B6') return;
  if (r.getValue() === true) computeScores();
}

function ping() {
  const ss = getSS();
  return { ok: true, sheetName: ss.getName(), sheetUrl: ss.getUrl() };
}

// ── 工作分配：存在「工作分配」工作表（也可以直接在試算表裡改）──
/** 試算表裡的負責人可以只寫姓名（例如「陳彥方」），會自動換成「多04陳彥方」；已經是完整寫法的不變 */
function nameFixer() {
  let list = [];
  try { list = getStudents().students; } catch (e) { /* 沒有名單就不換 */ }
  const set = {}, byName = {};
  list.forEach(k => { set[k] = 1; const m = k.match(/^\D*?\d+(.*)$/); const n = m ? m[1] : k; byName[n] = byName[n] ? '' : k; });
  const byCode = {};
  list.forEach(k => { const c = faceCode(k); if (c) byCode[c] = k; });
  return s => {
    s = String(s || '').normalize('NFKC').replace(/\s+/g, '');
    if (!s || set[s]) return s;
    if (byName[s]) return byName[s];                 // 只寫姓名
    const c = faceCode(s);                            // 座號寫法不同（多4陳彥方、多 04）
    if (c && byCode[c]) return byCode[c];
    return s;
  };
}
function getRoster() {
  const sh = getSS().getSheetByName(SHEET_ROSTER);
  const roster = { jobs: {}, inspectors: {}, labels: {} };
  if (!sh || sh.getLastRow() < 2) return roster;
  const fix = nameFixer();
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getDisplayValues().forEach(r => {
    const id = String(r[0]).trim().toUpperCase();
    const names = [r[2], r[3]].map(fix).filter(Boolean);
    if (!id) return;
    if (id === 'CLASS') { roster.jobs.CLASS = [String(r[2]).trim()]; return; }
    if (/^[IC]\d+$/.test(id)) roster.inspectors[id] = names[0] || '';  // I＝環保股長、C＝其他幹部
    else { roster.jobs[id] = names; if (String(r[1]).trim()) roster.labels[id] = String(r[1]).trim(); }
  });
  roster.workCaps = Object.fromEntries(workDefinitions().map(d => [d.id, d.cap]));
  Object.assign(roster.jobs, controlRead('ROSTER_EXTRA_IN',{}));
  return roster;
}

function saveRoster(r, who, options) {
  return withLock(() => {
    let defs;
    if (r.workDefs !== undefined) {
      if (!who?.teacher) throw new Error('只有導師可以更改各區人數');
      defs = normalizeWorkDefinitions(r.workDefs);
      for (const d of defs) {
        const [area,id] = d.id.split(':');
        const names = (area === 'out' ? r.outdoor : r)?.jobs?.[id] || [];
        if (names.filter(Boolean).length > d.cap) throw new Error(d.name+' 的負責人數超過名額');
      }
    }
    const state=controlRead('WORK_PICK',{});
    skipIgnoredWorkTurns(state);
    if (state.open) {
      if(!who?.teacher || !options?.stopWorkPick)throw new Error('工作選填狀態仍為開放（尚有 '+state.order.slice(state.turn).filter(k=>!ignoredStudents().has(k)&&!state.picks?.[k]).length+' 人未選）。導師可確認停止後儲存，原選填紀錄會保留。');
      if(options.workSession!==state.session)throw new Error('選填輪次已變更，請重新讀取後再儲存');
      controlSave('WORK_MANUAL_BACKUP',{at:Date.now(),state:state,roster:rosterWithOutdoor()});
      state.open=false;
      controlAudit(who,'手動調整前停止工作選填','',state.session||'舊輪次');
    }
    // 手動名單優先，之後不能再用舊選填快照覆寫。
    state.pendingSync=false;state.manualEditAt=Date.now();
    controlSave('WORK_PICK',state);
    const sh = getSheet(SHEET_ROSTER, HEAD_ROSTER);
    const labels = r.labels || {};
    const rows = [];
    Object.keys(r.inspectors || {}).forEach(id => rows.push([id, labels[id] || '環保股長', r.inspectors[id] || '', '']));
    Object.keys(r.jobs || {}).forEach(id => {
      const n = r.jobs[id] || [];
      rows.push([id, labels[id] || '', n[0] || '', n[1] || '']);
    });
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_ROSTER.length).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, HEAD_ROSTER.length).setValues(rows);
    controlSave('ROSTER_EXTRA_IN',r.jobs || {});
    if (r.outdoor) saveOutdoor(r.outdoor);
    if (defs) {
      controlSave('WORK_DEFS',defs);
      controlAudit(who,'調整掃區人數','',JSON.stringify(defs));
    }
    return { ok: true, roster: rosterWithOutdoor() };
  });
}

// ── 外掃區：工作分配存在這份試算表的「外掃工作分配」工作表（以這個 App 為主）──
// 舊的「外掃區檢查」App 試算表只在第一次（這裡還是空的）自動匯入一次；之後要同步回去，用試算表選單「同步到舊的外掃 App」
function outdoorId() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('OUTDOOR_SHEET_ID') || CONFIG.OUTDOOR_SHEET_ID;
  if (id) return id;
  // 沒設定時，自動找「商一甲 APP 專用」資料夾裡檔名含「外掃」的試算表，找到就記下來
  const f = listSheetFiles().find(x => /外掃/.test(x.getName()));
  if (!f) return '';
  props.setProperty('OUTDOOR_SHEET_ID', f.getId());
  return f.getId();
}
function outdoorSheet() {
  const id = outdoorId();
  if (!id) return null;
  try {
    const ss = SpreadsheetApp.openById(id);
    return { ss: ss, sh: ss.getSheetByName(SHEET_ROSTER) };
  } catch (e) { return null; }
}
/** 讀一張「代號／工作內容／負責人1／負責人2」的工作表 → { jobs, inspectors, labels } */
function readOutdoorRows(sh) {
  const out = { jobs: {}, inspectors: {}, labels: {} };
  if (!sh || sh.getLastRow() < 2) return out;
  const fix = nameFixer();
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getDisplayValues().forEach(r => {
    const id = String(r[0]).trim().toUpperCase();
    if (!id || id === 'CLASS') return;
    const names = [r[2], r[3]].map(fix).filter(Boolean);
    out.labels[id] = String(r[1]).trim();
    if (/^I\d+$/.test(id)) out.inspectors[id] = names[0] || '';
    else out.jobs[id] = names;
  });
  return out;
}
/** 外掃的工作分配：{ name, jobs:{J01:[..]}, inspectors:{I1:..}, labels:{J01:'公佈欄玻璃 1、…'} } */
function getOutdoor() {
  let sh = getSS().getSheetByName(SHEET_OUT);
  if ((!sh || sh.getLastRow() < 2) && !PropertiesService.getScriptProperties().getProperty('OUT_IMPORTED')) {
    importOutdoorFromOldApp(true); // 第一次：從舊的外掃 App 匯入
    sh = getSS().getSheetByName(SHEET_OUT);
  }
  const out = Object.assign({ name: SHEET_OUT }, readOutdoorRows(sh));
  Object.assign(out.jobs, controlRead('ROSTER_EXTRA_OUT',{}));
  return out;
}
/** 把外掃工作分配寫進工作表：只更新有傳來的代號，其他列原封不動 */
function writeOutdoorRows(sh, o) {
  const n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, 4).getDisplayValues() : [];
  const at = {};
  rows.forEach((r, i) => { at[String(r[0]).trim()] = i; });
  const put = (id, label, names) => {
    const v = [id, label, names[0] || '', names[1] || ''];
    if (at[id] != null) { v[1] = rows[at[id]][1] || label; rows[at[id]] = v; } else { at[id] = rows.length; rows.push(v); }
  };
  const labels = o.labels || {};
  Object.keys(o.inspectors || {}).forEach(id => put(id, labels[id] || '檢查人', [o.inspectors[id]]));
  Object.keys(o.jobs || {}).forEach(id => put(id, labels[id] || '', o.jobs[id] || []));
  if (rows.length) sh.getRange(2, 1, rows.length, 4).setValues(rows);
}
function saveOutdoor(o) {
  const extra = controlRead('ROSTER_EXTRA_OUT',{});
  Object.assign(extra, o.jobs || {}); controlSave('ROSTER_EXTRA_OUT',extra);
  writeOutdoorRows(getSheet(SHEET_OUT, HEAD_ROSTER), o);
}
/** 從舊的外掃 App 試算表匯入（第一次自動；選單也可以手動重新匯入，會覆蓋這裡的） */
function importOutdoorFromOldApp(auto) {
  const props = PropertiesService.getScriptProperties();
  const x = outdoorSheet();
  if (!x || !x.sh) {
    if (auto) { props.setProperty('OUT_IMPORTED', '1'); return; }
    throw new Error('找不到舊的外掃 App 試算表（「' + CONFIG.FOLDER_NAME + '」資料夾裡檔名含「外掃」的試算表）');
  }
  const o = readOutdoorRows(x.sh);
  const sh = getSheet(SHEET_OUT, HEAD_ROSTER);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_ROSTER.length).clearContent();
  writeOutdoorRows(sh, o);
  props.setProperty('OUT_IMPORTED', '1');
  if (!auto) try { SpreadsheetApp.getUi().alert('完成：已從「' + x.ss.getName() + '」匯入外掃工作分配。'); } catch (e) { /* 從編輯器執行 */ }
}
/** 試算表選單：把這裡的外掃工作分配寫回舊的外掃 App（需要時才用） */
function pushOutdoorToOldApp() {
  const x = outdoorSheet();
  if (!x) throw new Error('找不到舊的外掃 App 試算表');
  let sh = x.sh;
  if (!sh) { sh = x.ss.insertSheet(SHEET_ROSTER); sh.getRange(1, 1, 1, HEAD_ROSTER.length).setValues([HEAD_ROSTER]).setFontWeight('bold'); }
  writeOutdoorRows(sh, getOutdoor());
  try { SpreadsheetApp.getUi().alert('完成：已把外掃工作分配同步到「' + x.ss.getName() + '」。'); } catch (e) { /* 從編輯器執行 */ }
}
function rosterWithOutdoor() {
  const r = getRoster();
  r.outdoor = getOutdoor();
  r.courseHelpers = courseHelperMap();
  // 幹部名單工作表：網頁依職位自動排入幹部欄位（不用在網頁上再填）
  if (rosterSheet()) { r.cadres = cadreMap(); r.cadreSource = rosterSheet().getName(); }
  if (!r.jobs.CLASS || !r.jobs.CLASS[0]) r.jobs.CLASS = [CONFIG.CLASS_NAME];
  const ignored = ignoredStudents();
  for (const area of [r, r.outdoor]) {
    for (const id of Object.keys(area.jobs || {})) if (id !== 'CLASS') area.jobs[id] = area.jobs[id].filter(key => !ignored.has(key));
    for (const id of Object.keys(area.inspectors || {})) if (ignored.has(area.inspectors[id])) area.inspectors[id] = '';
  }
  for (const key of ignored) if (r.cadres) delete r.cadres[key];
  for (const role of Object.keys(r.courseHelpers || {})) r.courseHelpers[role] = r.courseHelpers[role].filter(key => !ignored.has(key));
  return r;
}
function setOutdoorSheet(url) {
  const s = String(url || '').trim();
  const m = s.match(/\/d\/([\w-]{20,})/) || s.match(/^([\w-]{20,})$/);
  if (!m) throw new Error('請貼上外掃區 Google 試算表的網址');
  let ss;
  try { ss = SpreadsheetApp.openById(m[1]); } catch (e) { throw new Error('打不開這份試算表，請確認是你的帳號可以編輯的試算表'); }
  if (!ss.getSheetByName(SHEET_ROSTER)) throw new Error('「' + ss.getName() + '」裡沒有「工作分配」工作表，請確認是外掃區的試算表');
  PropertiesService.getScriptProperties().setProperty('OUTDOOR_SHEET_ID', m[1]);
  return { ok: true, name: ss.getName(), roster: rosterWithOutdoor() };
}

// ── 名單與排名 ──
function listSheetFiles() {
  const files = [];
  const it = getRootFolder().getFilesByType(MimeType.GOOGLE_SHEETS);
  while (it.hasNext()) files.push(it.next());
  return files;
}
const isRankName = n => /排名|成績/.test(n);
function rosterFile() {
  const files = listSheetFiles().filter(f => !isRankName(f.getName()) && !/外掃/.test(f.getName()));
  if (!files.length) throw new Error('「' + CONFIG.FOLDER_NAME + '」資料夾裡找不到名單試算表');
  files.sort((a, b) => (/名單/.test(b.getName()) ? 1 : 0) - (/名單/.test(a.getName()) ? 1 : 0));
  return files[0];
}
function rankFile() {
  const files = listSheetFiles().filter(f => isRankName(f.getName()));
  files.sort((a, b) => b.getLastUpdated() - a.getLastUpdated()); // 最新修改的那份
  return files[0] || null;
}

/** 讀取試算表第一個工作表：找到含「姓名」或「名次」的標題列 */
function readTable(file) {
  return tableOf(SpreadsheetApp.openById(file.getId()).getSheets()[0].getDataRange().getDisplayValues(), file.getName());
}
function tableOf(values, name) {
  const h = values.findIndex(r => r.some(c => /^(姓名|名次|班排名|排名|座號)$/.test(String(c).trim())));
  if (h < 0) throw new Error('「' + name + '」裡找不到標題列（姓名／座號／名次）');
  const head = values[h].map(c => String(c).trim());
  const col = re => head.findIndex(c => re.test(c));
  const cId = col(/身[分份]證/);
  // 職位：從「職位」那一欄開始往右（合併儲存格的標題只在第一欄），不含身分證字號
  const c0 = col(/職位|幹部/);
  const cRoles = [];
  if (c0 >= 0) for (let i = c0; i < head.length; i++) if (i !== cId && (i === c0 || !head[i] || /職位|幹部/.test(head[i]))) cRoles.push(i);
  return {
    rows: values.slice(h + 1), name: name, headRow: h + 1, head: head,
    cDept: col(/^科別$/), cNo: col(/^座號$/), cName: col(/^姓名$/),
    cRank: col(/^(班排名|名次|排名|班級名次)$/), cId: cId, cRoles: cRoles,
  };
}
const isMonitor = key => cadreRoles(key).some(r => /^副?班長$/.test(String(r).trim()));
/** 班長、副班長、環保股長（衛生股長）可以修改工作分配 */
function canEditRoster(key) {
  return cadreRoles(key).some(r => /^(副?班長|環保|衛生)/.test(String(r).trim()));
}
/** 導師在 App 裡修改幹部名單：pairs＝[[同學, 職位], …]，寫回「學生/幹部名單」的職位欄（身分證字號等其他欄位不動） */
function saveCadres(pairs) {
  const sh = rosterSheet();
  if (!sh) throw new Error('找不到「' + CONFIG.ROSTER_SHEET + '」工作表');
  return withLock(() => {
    const t = tableOf(sh.getDataRange().getDisplayValues(), sh.getName());
    const roles = {};
    pairs.forEach(p => { const k = String(p[0] || '').trim(), r = String(p[1] || '').trim(); if (k && r) (roles[k] = roles[k] || []).push(r); });
    let cols = t.cRoles.slice();
    if (!cols.length) { // 還沒有職位欄：在最右邊加一欄
      const c = sh.getLastColumn() + 1;
      sh.getRange(t.headRow, c).setValue('職位').setFontWeight('bold');
      cols = [c - 1];
    }
    const n = t.rows.length;
    if (!n) return { ok: true, roster: rosterWithOutdoor() };
    const vals = cols.map(() => []);
    t.rows.forEach(r => {
      const p = personOf(t, r), list = p.name ? roles[p.key] || [] : null;
      cols.forEach((c, j) => {
        if (!list) { vals[j].push([r[c] || '']); return; }        // 不是學生的列：原封不動
        vals[j].push([j < cols.length - 1 ? list[j] || '' : list.slice(j).join('、')]); // 職位太多就寫在最後一欄
      });
    });
    cols.forEach((c, j) => sh.getRange(t.headRow + 1, c + 1, n, 1).setValues(vals[j]));
    return { ok: true, roster: rosterWithOutdoor() };
  });
}
/** 名單工作表：CONFIG.ROSTER_SHEET，找不到就試常見的名稱（改過分頁名稱也讀得到） */
function rosterSheet() {
  const ss = getSS();
  const names = [CONFIG.ROSTER_SHEET, '學生/幹部名單', '學生／幹部名單', '幹部名單', '學生名單', '名單'];
  for (let i = 0; i < names.length; i++) { const sh = ss.getSheetByName(names[i]); if (sh) return sh; }
  return null;
}
/** 全班名單：這份試算表的「幹部名單」工作表；沒有的話用資料夾裡的名單試算表 */
function rosterTable() {
  const sh = rosterSheet();
  if (sh) return tableOf(sh.getDataRange().getDisplayValues(), sh.getName());
  return readTable(rosterFile());
}
/** 幹部：同學 → 職位（同一人可以兼好幾個） */
function cadreMap() {
  const t = rosterTable(), out = {};
  t.rows.forEach(r => {
    const p = personOf(t, r);
    const roles = [].concat.apply([], t.cRoles.map(i => String(r[i] || '').split(/[、,，]/))).map(x => x.trim()).filter(Boolean);
    if (p.name && roles.length) out[p.key] = roles;
  });
  return out;
}
function personOf(t, r) {
  const name = t.cName >= 0 ? String(r[t.cName] || '').trim() : '';
  const dept = t.cDept >= 0 ? String(r[t.cDept] || '').trim() : '';
  let no = t.cNo >= 0 ? String(r[t.cNo] || '').trim() : '';
  if (/^\d$/.test(no)) no = '0' + no;
  if (/^\d{3,}$/.test(no)) no = String(Number(no)).padStart(2, '0');
  const id = t.cId >= 0 ? normId(r[t.cId]) : '';
  const rank = t.cRank >= 0 ? parseInt(String(r[t.cRank]).replace(/[^\d]/g, ''), 10) : NaN;
  return { key: dept + no + name, dept: dept, no: no, name: name, id: id, rank: rank };
}

/** 從名單試算表讀取學生（需有「姓名」欄，可有「科別」「座號」） */
function getStudents(includeInactive = false) {
  const t = rosterTable();
  if (t.cName < 0) throw new Error('名單「' + t.name + '」裡找不到「姓名」欄');
  const students = t.rows.map(r => personOf(t, r)).filter(p => p.name).map(p => p.key);
  if (!includeInactive) {
    const ignored = ignoredStudents();
    for (let i = students.length - 1; i >= 0; i--) if (ignored.has(students[i])) students.splice(i, 1);
  }
  return { ok: true, source: t.name, className: CONFIG.CLASS_NAME || t.name.replace(/名單.*$/, '').trim(), students: students };
}

/** 名單＋排名合併：每位同學的名次與身分證字號 */
function readPeople() {
  const rt = rosterTable();
  const rf = { getName: () => rt.name };
  const people = rt.rows.map(r => personOf(rt, r)).filter(p => p.name);
  const kf = rankFile();
  let source = '';
  if (kf) {
    source = kf.getName();
    const kt = readTable(kf);
    if (kt.cRank < 0) throw new Error('排名檔「' + source + '」裡找不到「名次」欄');
    kt.rows.map(r => personOf(kt, r)).forEach(q => {
      if (!q.name && !q.no) return;
      // 先用 科別＋座號＋姓名 比對，其次姓名（不重複時），最後 科別＋座號
      let p = people.find(x => x.key === q.key);
      if (!p && q.name) { const s = people.filter(x => x.name === q.name); if (s.length === 1) p = s[0]; }
      if (!p && q.no) { const s = people.filter(x => x.no === q.no && (!q.dept || x.dept === q.dept)); if (s.length === 1) p = s[0]; }
      if (!p) return;
      if (!isNaN(q.rank)) p.rank = q.rank;
      if (q.id) p.id = q.id;
    });
  } else if (rt.cRank >= 0) {
    source = rf.getName() + '（名次欄）';
  }
  // 「扣分統計」填了段考成績：用最近一次段考的名次（優先於排名檔）
  let fromExam = false;
  try {
    const R = examRanks();
    if (R) {
      people.forEach(p => { p.rank = R.latestRank[p.key] || NaN; });
      source = '扣分統計・' + R.label; fromExam = true;
    }
  } catch (e) { Logger.log('段考名次讀取失敗：' + e); }
  return { people: people, source: source, fromExam: fromExam };
}

/** 試算表選單：檢查哪些同學沒有名次或身分證字號 */
function checkPeople() {
  const r = readPeople();
  const noRank = r.people.filter(p => isNaN(p.rank)).map(p => p.key);
  const noId = r.people.filter(p => !p.id).map(p => p.key);
  const msg = '名單 ' + r.people.length + ' 人\n排名來源：' + (r.source || '（找不到排名檔）') +
    '\n\n沒有名次：' + (noRank.join('、') || '無') + '\n\n沒有身分證字號：' + (noId.join('、') || '無');
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}

// ── 學生登入：身分證字號 → 雜湊比對 ──
function normId(s) { return String(s || '').normalize('NFKC').replace(/\s+/g, '').toUpperCase(); }
function hashId(id) {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty('ID_SALT');
  if (!salt) { salt = Utilities.getUuid(); props.setProperty('ID_SALT', salt); }
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + id, Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function idMap(force) {
  const cache = CacheService.getScriptCache();
  if (!force) { const c = cache.get('IDMAP'); if (c) return JSON.parse(c); }
  const map = {};
  readPeople().people.forEach(p => { if (p.id) map[hashId(p.id)] = p.key; });
  cache.put('IDMAP', JSON.stringify(map), 1800);
  return map;
}
function keyOfId(idno) {
  const id = normId(idno);
  if (!/^[A-Z][A-Z0-9]\d{8}$/.test(id)) return '';
  const h = hashId(id);
  return idMap(false)[h] || idMap(true)[h] || '';
}
// 登入代碼＝「身分｜同學｜到期時間」＋用只有這個 Apps Script 知道的密鑰算出的簽章。
// 不用存在任何地方；密鑰換掉（讓所有人重新登入）後，舊的代碼全部失效。
function sessionSecret() {
  const props = PropertiesService.getScriptProperties();
  let k = props.getProperty('SESSION_SECRET');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('SESSION_SECRET', k); }
  return k;
}
function signSession(payload) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, sessionSecret(), Utilities.Charset.UTF_8)).replace(/=+$/, '');
}
function newSession(role, key) {
  const payload = role + '|' + key + '|' + (Date.now() + CONFIG.SESSION_DAYS * 86400e3);
  return Utilities.base64EncodeWebSafe(payload, Utilities.Charset.UTF_8).replace(/=+$/, '') + '.' + signSession(payload);
}
/** 驗證登入代碼：正確且沒過期就回傳「身分|同學」，否則回傳空字串 */
function readSession(sid) {
  const i = sid.indexOf('.');
  if (i < 0) return CacheService.getScriptCache().get('sid:' + sid) || ''; // 舊版（6 小時）的代碼
  let payload;
  try {
    const b = sid.slice(0, i);
    payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(b + '==='.slice((b.length + 3) % 4))).getDataAsString('UTF-8');
  } catch (e) { return ''; }
  if (signSession(payload) !== sid.slice(i + 1)) return '';
  const m = payload.match(/^([SCG])\|(.*)\|(\d+)$/);
  if (!m || Date.now() > Number(m[3])) return '';
  return m[1] + '|' + m[2];
}
/** 任課老師登入：不用密碼（或輸入 GUEST_CODE），只能抽籤、看座位表 */
/** 任課老師登入碼：導師在 App「設定」裡改的（存在指令碼屬性，重新貼上 Code.gs 也不會不見）；沒改過才用 CONFIG.GUEST_CODE */
function guestCode() {
  const p = PropertiesService.getScriptProperties().getProperty('GUEST_CODE');
  return p !== null ? p : CONFIG.GUEST_CODE;
}
function setGuestCode(code) {
  code = String(code || '').trim().slice(0, 30);
  PropertiesService.getScriptProperties().setProperty('GUEST_CODE', code);
  return { ok: true, code: code };
}
function guestLogin(code) {
  const need = guestCode();
  if (need && normPw(code) !== normPw(need)) {
    return { ok: false, error: code ? '登入碼錯誤' : '請輸入任課老師登入碼', code: 'guestcode' };
  }
  return { ok: true, sid: newSession('G', '任課老師'), className: CONFIG.CLASS_NAME };
}
/** 試算表選單：讓所有學生、幹部重新登入（例如有人手機遺失） */
function resetSessions() {
  PropertiesService.getScriptProperties().deleteProperty('SESSION_SECRET');
  try { SpreadsheetApp.getUi().alert('完成：所有學生、幹部下次打開 App 都要重新輸入身分證字號。'); } catch (e) { /* 從編輯器執行時沒有畫面 */ }
}
function stuLogin(idno) {
  if (!/^[A-Z][A-Z0-9]\d{8}$/.test(normId(idno))) return { ok: false, error: '身分證字號格式不正確' };
  const key = keyOfId(idno);
  if (key && ignoredStudents().has(key)) return {ok:false,error:'此帳號已暫停參與班務'};
  if (!key) {
    Utilities.sleep(1500); // 放慢亂猜的速度
    return { ok: false, error: '找不到這個身分證字號，請確認後再試，或請導師檢查名單', code: 'idno' };
  }
  const cls = getRoster().jobs.CLASS;
  return { ok: true, sid: newSession('S', key), me: key, className: (cls && cls[0]) || '' };
}

/** 幹部名單（工作分配工作表中 I、C 開頭的列）：同學 → 職位 */
function cadreRoles(key) {
  if (rosterSheet()) return cadreMap()[key] || [];
  const sh = getSS().getSheetByName(SHEET_ROSTER);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues()
    .filter(r => /^[IC]\d+$/.test(String(r[0]).trim()) && String(r[2]).trim() === key)
    .map(r => String(r[1]).replace(/（.*$/, '').trim() || '幹部');
}
/** 課表中由導師指定的小老師；幹部名單上的小老師由 cadreRoles 處理。 */
function courseHelperRoles(key) {
  const helpers = courseHelperMap();
  return Object.keys(helpers).filter(c => Array.isArray(helpers[c]) && helpers[c].indexOf(key) >= 0)
    .map(c => c + '小老師');
}
/** 外掃監督（外掃試算表的 I1 北區、I2 南區）→ 職位名稱 */
function outdoorRoles(key) {
  const o = getOutdoor();
  if (!o) return [];
  const names = { I1: '外掃北區檢查人員', I2: '外掃南區檢查人員' };
  return Object.keys(o.inspectors).filter(id => o.inspectors[id] === key).map(id => names[id] || '外掃檢查人');
}
/** 可以做掃地檢查：環保股長（內掃）或外掃監督 */
function isInspector(key) {
  const r = getRoster().inspectors;
  return Object.keys(r).some(id => /^I\d+$/.test(id) && r[id] === key)
    || cadreRoles(key).some(x => /衛生|環保/.test(x)) || outdoorRoles(key).length > 0;
}

/** 老師／幹部登入：導師用統一密碼；幹部用自己的身分證字號（首字母大小寫都可以） */
function unifiedLogin(pw) {
  if(!normPw(pw))return {ok:false,error:'請輸入登入密碼或自己的身分證字號',code:'token'};
  if(normPw(pw)===normPw(CONFIG.TOKEN))return staffLogin(pw,true);
  const guest=guestCode();
  if(normPw(guest)&&normPw(pw)===normPw(guest))return Object.assign(guestLogin(pw),{role:'guest'});
  return staffLogin(pw,true);
}
function staffLogin(pw, unified = false) {
  if (normPw(pw) && normPw(pw) === normPw(CONFIG.TOKEN)) return { ok: true, role: 'teacher', roster: rosterWithOutdoor() };
  if (!/^[A-Z][A-Z0-9]\d{8}$/.test(normId(pw))) {
    Utilities.sleep(1000);
    return { ok: false, error: '密碼錯誤', code: 'token' };
  }
  const key = keyOfId(pw);
  if (key && ignoredStudents().has(key)) return {ok:false,error:'此帳號已暫停參與班務'};
  if (!key) {
    Utilities.sleep(1500);
    return { ok: false, error: '找不到這個身分證字號，請確認後再試', code: 'idno' };
  }
  const roles = cadreRoles(key).concat(outdoorRoles(key), courseHelperRoles(key));
  if (!roles.length) {
    if (!unified) return { ok: false, error: key + ' 不在幹部名單中，請使用班級登入' };
    return { ok: true, role: 'student', sid: newSession('S', key), me: key, roles: [], roster: rosterWithOutdoor() };
  }
  return { ok: true, role: 'cadre', sid: newSession('C', key), me: key, roles: roles, roster: rosterWithOutdoor() };
}

/** 頭像近況：僅導師、可評分幹部與本人可讀，沒有假卡、備註或身分證資料。 */
function studentSnapshot(who, requested) {
  if (!who || who.role === 'G') throw new Error('請先登入班級帳號');
  const students=getStudents().students, code=faceCode(requested);
  const key = students.find(k=>k===requested) || (code && students.find(k=>faceCode(k)===code));
  if (!key) throw new Error('找不到這位同學');
  if (!who.teacher && who.key !== key && !canScoreKey(who.key)) throw new Error('僅導師、評分幹部或本人可查看紀錄');
  const today = ymd(new Date()), dates = Array.from({length:10},(_,i)=>dutyDateAdd(today,i-9));
  const days = dates.map(date=>({date:date,good:0,flaw:0,bad:0,absent:0,leave:[],periods:[],school:dutySchoolDay(date)}));
  const byDate = Object.fromEntries(days.map(d=>[d.date,d]));
  const dailyPeriods = Object.fromEntries(dates.map(d=>[d,new Set()]));
  leaveRows().filter(x=>x.key===key && x.status!=='已取消').forEach(x=>days.forEach(d=>{
    if (!d.school || d.date<x.from || d.date>x.to) return;
    const periods=leavePeriodsOn(x,d.date);
    if(!periods.length)return;
    d.leave.push({type:x.type,fromP:periods[0],toP:periods[periods.length-1],periods});
    periods.filter(p=>p>0).forEach(p=>dailyPeriods[d.date].add(p));
  }));
  const live=getSS().getSheetByName(SHEET_LIVE);
  if(live && live.getLastRow()>1) {
    const latest={};
    live.getRange(2,1,live.getLastRow()-1,3).getValues().forEach(r=>{
      const date=r[0] instanceof Date?ymd(r[0]):String(r[0]),d=byDate[date];if(!d || !d.school)return;
      const rec=arenaJson(r[2]);if(!rec)return;
      const status=(rec.status||{})[key]||'',absent=!!(rec.absent||{})[key]||status==='未出席';
      latest[date+'|'+String(r[1])]={d:d,status:status,absent:absent};
    });
    Object.values(latest).forEach(x=>{if(x.status==='好')x.d.good++;if(x.status==='有瑕疵')x.d.flaw++;if(x.status==='不好')x.d.bad++;if(x.absent)x.d.absent++;});
  }
  days.forEach(d=>{d.periods=[...dailyPeriods[d.date]].sort((a,b)=>a-b);});
  const ps=getSS().getSheetByName(SHEET_POINTS),points=[];
  if(ps && ps.getLastRow()>1)ps.getRange(2,1,ps.getLastRow()-1,HEAD_POINTS.length).getValues().forEach(r=>{
    if(String(r[1]).trim()!==key)return;const date=r[0] instanceof Date?ymd(r[0]):String(r[0]);
    if(date<dates[0] || date>today)return;
    points.push({date:date,p:Number(r[2])||0,cat:String(r[3]),reason:String(r[4]),by:String(r[5]),t:r[6] instanceof Date?r[6].getTime():0});
  });
  points.sort((a,b)=>b.date.localeCompare(a.date)||b.t-a.t);
  return {ok:true,key:key,today:today,days:days,points:points.slice(0,12),todayLeave:byDate[today].leave,todayPeriods:byDate[today].periods};
}

// ── 加扣分：導師與幹部登記，一定要有理由 ──
function pointsSheet() { return getSheet(SHEET_POINTS, HEAD_POINTS); }
function addPoints(rows, who) {
  if (!who.teacher && !canScoreKey(who.key)) throw new Error('你已經不在幹部或小老師名單中，不能登記加扣分');
  const now = new Date();
  const clean = rows.map(r => {
    const p = Number(r.points);
    const reason = String(r.reason || '').trim().slice(0, 100);
    const student = String(r.student || '').trim();
    if (!student || !Number.isFinite(p) || !p || Math.abs(p) > 100 || !reason) throw new Error('資料不完整：每一筆都要有同學、有效分數（大於 0、最多 100，可包含小數）和理由');
    return [toDate(r.date), student, p, String(r.cat || '其他').slice(0, 10), reason, who.key, now, String(r.id || Utilities.getUuid())];
  });
  withLock(() => {
    const sh = pointsSheet();
    const start = sh.getLastRow() + 1;
    sh.getRange(start, 1, clean.length, HEAD_POINTS.length).setValues(clean);
    sh.getRange(start, 1, clean.length, 1).setNumberFormat('yyyy/mm/dd');
    sh.getRange(start, 7, clean.length, 1).setNumberFormat('yyyy/mm/dd hh:mm');
  });
  try { withLock(() => clean.filter(r => r[2] > 0).forEach(r => petLay(r[1], r[4], null, r[2]))); } catch (e) { Logger.log('寵物蛋：' + e); }   // 🐾 被加幾分就生幾顆寵物蛋
  return { ok: true, rows: getPoints(7, who) };
}
function getPoints(days, who) {
  const sh = pointsSheet();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const since = Date.now() - (Number(days) || 14) * 86400e3;
  return sh.getRange(2, 1, n, HEAD_POINTS.length).getValues()
    .filter(r => (who.teacher || String(r[5]) === who.key) && (r[6] instanceof Date ? r[6].getTime() : 0) >= Math.max(since, resetAt()))
    .slice(-60).reverse()
    .map(r => ({
      id: String(r[7]), date: r[0] instanceof Date ? Utilities.formatDate(r[0], CONFIG.TIMEZONE, 'yyyy/MM/dd') : String(r[0]),
      student: String(r[1]), points: Number(r[2]), cat: String(r[3]), reason: String(r[4]), by: String(r[5]),
      time: r[6] instanceof Date ? Utilities.formatDate(r[6], CONFIG.TIMEZONE, 'MM/dd HH:mm') : '',
    }));
}
function delPoints(id, who) {
  withLock(() => {
    const sh = pointsSheet();
    const n = sh.getLastRow() - 1;
    if (n < 1) return;
    const vals = sh.getRange(2, 1, n, HEAD_POINTS.length).getValues();
    const i = vals.findIndex(r => String(r[7]) === String(id));
    if (i < 0) throw new Error('找不到這筆紀錄（可能已經刪除了）');
    if (!who.teacher && String(vals[i][5]) !== who.key) throw new Error('只能刪除自己登記的紀錄');
    sh.deleteRow(i + 2);
  });
  return { ok: true, rows: getPoints(7, who) };
}

// ── 商店：用加分的點數買大頭照配件（可以自己用或送人），配件有效 10 天 ──
function accFolder() {
  const root = getRootFolder();
  const it = root.getFoldersByName(CONFIG.ACC_FOLDER);
  return it.hasNext() ? it.next() : root.createFolder(CONFIG.ACC_FOLDER);
}
/** 內建配件（網站上的 assets/acc/catalog.json）＋雲端硬碟「配件」資料夾裡的圖片 */
function catalog() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('ACC_CATALOG');
  if (c) return JSON.parse(c);
  let list = [];
  try {
    list = JSON.parse(UrlFetchApp.fetch(CONFIG.SITE_URL + 'assets/acc/catalog.json', { muteHttpExceptions: true }).getContentText())
      .map(a => ({ id: String(a.id), name: String(a.name), price: Math.max(0, Number(a.price) || 0), src: String(a.src) }));
  } catch (e) { /* 讀不到網站就只用雲端硬碟的 */ }
  const it = accFolder().getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (!/^image\//.test(f.getMimeType())) continue;
    const base = f.getName().replace(/\.[^.]+$/, '');
    const m = base.normalize('NFKC').match(/^(.*?)[_\s-]+(\d+)$/);
    let meta = {};
    try { meta = JSON.parse(f.getDescription() || '{}') || {}; } catch (e) { /* 說明欄不是創造卡的格式 */ }
    list.push({ id: 'd:' + f.getId(), name: (m ? m[1] : base).trim(), price: m ? Number(m[2]) : CONFIG.ACC_DEFAULT_PRICE, t: f.getLastUpdated().getTime(), creator: String(meta.creator || ''), delisted: !!meta.delisted });
  }
  // 已下架的商品：等到買的人都過期了，才把圖片丟到垃圾桶
  const off = list.filter(a => a.delisted);
  if (off.length) {
    const today = ymd(new Date()), inUse = {};
    invRows().forEach(x => { if (x.exp >= today) inUse[x.acc] = true; });
    off.filter(a => !inUse[a.id]).forEach(a => { try { DriveApp.getFileById(a.id.slice(2)).setTrashed(true); } catch (e) { /* 已經不在了 */ } });
    list = list.filter(a => !a.delisted || inUse[a.id]);
  }
  cache.put('ACC_CATALOG', JSON.stringify(list), 600);
  return list;
}
/** 雲端硬碟配件的圖片（透明 PNG 原檔，太大的略過）；have＝手機上已有的版本 */
/** 同學創造的商品圖片：want＝只要這幾張（一次幾張，回應小、比較不會失敗）；沒給就是全部還沒有的 */
function accImages(have, want) {
  const out = {}, ids = [], only = Array.isArray(want) ? want.map(String).slice(0, 8) : null;
  catalog().filter(a => a.id.indexOf('d:') === 0).forEach(a => {
    ids.push(a.id);
    if (only ? only.indexOf(a.id) < 0 : have[a.id] === a.t) return;
    try {
      const b = DriveApp.getFileById(a.id.slice(2)).getBlob();
      if (b.getBytes().length > 400000) return;
      out[a.id] = { t: a.t, d: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
    } catch (e) { /* 檔案被刪了 */ }
  });
  return { ok: true, images: out, ids: ids };
}
const ymd = d => Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy/MM/dd');
/** 從今天起算第 n 天的日期（今天算第 1 天；週末、假日都算） */
function daysLater(n) {
  const t = ymd(new Date()).split('/').map(Number);
  return ymd(new Date(Date.UTC(t[0], t[1] - 1, t[2] + n - 1, 4)));   // 台北中午，不受專案時區影響
}
function invRows() {
  const sh = getSheet(SHEET_INV, HEAD_INV);
  const n = sh.getLastRow() - 1;
  const sold=new Set(spendRows().filter(x=>x.use==='賣出道具').map(x=>x.target));
  return n > 0 ? sh.getRange(2, 1, n, HEAD_INV.length).getDisplayValues().map((r, i) => ({
    row: i + 2, id: r[0], owner: sold.has('acc:'+r[0])?'':r[1], acc: r[2], name: r[3], price: Number(r[4]) || 0, buyer: r[5], time: r[6], exp: r[7], note: r[8],
  })) : [];
}
const UNLIMITED = 999999; // 導師的點數（無限，方便試用商店）
/** 創造卡的收入：別人買了我創造的商品（導師試買的不算） */
function salesOf(key, inv) {
  const mine = {};
  catalog().forEach(a => { if (a.creator === key) mine[a.id] = a; });
  const rows = (inv || invRows()).filter(x => mine[x.acc] && x.buyer !== CONFIG.TEACHER_NAME);
  return { n: rows.length, income: rows.reduce((t, x) => t + x.price, 0), items: Object.keys(mine).map(id => ({ id: id, name: mine[id].name, price: mine[id].price, sold: rows.filter(x => x.acc === id).length, delisted: !!mine[id].delisted })) };
}
const timeOf = s => {
  if (s instanceof Date) return s.getTime();
  const str = String(s || '').trim();
  try { return Utilities.parseDate(str, CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm').getTime(); } catch (e) { /* 只有日期 */ }
  try { return Utilities.parseDate(str, CONFIG.TIMEZONE, 'yyyy/MM/dd').getTime() + 12 * 3600e3; } catch (e) { return 0; }
};
/** 商店點數：加分、作品收入、紅包 − 花掉的 − 扣分罰點（每扣 PENALTY_PER 分減 1 點，最少扣到 0）。
 *  依時間順序一筆一筆算，這樣「扣到 0 為止」才正確 */
function coinsOf(key, inv) {
  if (key === CONFIG.TEACHER_NAME) return { earned: UNLIMITED, spent: 0, coins: UNLIMITED, income: 0, penalty: 0 };
  inv = inv || invRows();
  const ev = []; // [時間, 種類(0 收入 1 花費 2 扣分), 數量]
  const psh = pointsSheet();
  const from = timeOf(CONFIG.PENALTY_FROM) - 12 * 3600e3;
  let earned = 0, minus = 0;
  if (psh.getLastRow() > 1) psh.getRange(2, 1, psh.getLastRow() - 1, 7).getValues().forEach(r => {
    if (String(r[1]).trim() !== key) return;
    const p = Number(r[2]) || 0, t = timeOf(r[6] || r[0]);
    if (p > 0) { earned += p; ev.push([t, 0, p]); }
    else if (p < 0 && t >= from) { minus += -p; ev.push([t, 2, -p]); }
  });
  const sales = salesOf(key, inv);
  const mine = {};
  sales.items.forEach(a => { mine[a.id] = true; });
  inv.filter(x => mine[x.acc] && x.buyer !== CONFIG.TEACHER_NAME).forEach(x => ev.push([timeOf(x.time), 0, x.price]));
  const packs = packsFor(key);
  packs.forEach(x => ev.push([timeOf(x.date), 0, x.points]));
  const invAw = investAwardsFor(key);
  invAw.forEach(x => ev.push([x.date.getTime(), 0, x.points]));
  let spent = 0, resale = 0;
  inv.filter(x => x.buyer === key).forEach(x => { spent += x.price; ev.push([timeOf(x.time), 1, x.price]); });
  spendRows().filter(x => x.who === key).forEach(x => { if(x.use==='賣出道具'){resale-=x.points;ev.push([x.t,0,-x.points]);}else{spent += x.points; ev.push([x.t, 1, x.points]);} });
  boxBonusRows().filter(x => x.key === key).forEach(x => ev.push([x.t, 0, x.points]));
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let coins = 0, acc = 0, penalty = 0;
  const per = Number(CONFIG.PENALTY_PER) || 2;
  ev.forEach(e => {
    if (e[1] === 0) coins += e[2];
    else if (e[1] === 1) coins -= e[2];
    else {
      const d = Math.floor((acc + e[2]) / per) - Math.floor(acc / per);
      acc += e[2];
      const take = Math.max(0, Math.min(d, coins)); // 最少扣到 0
      coins -= take; penalty += take;
    }
  });
  const bonus = boxBonusRows().filter(x => x.key === key);
  const giftPoints = bonus.reduce((n, x) => n + x.points, 0);
  const red = packs.reduce((t, x) => t + x.points, 0), invest = invAw.reduce((t, x) => t + x.points, 0);
  return { earned: earned + sales.income + red + invest + giftPoints + resale, resale:resale, giftPoints: giftPoints, spent: spent, coins: coins, income: sales.income, red: red, invest: invest, penalty: penalty, minus: minus };
}
function decoRows() {
  const sh = getSheet(SHEET_DECO, HEAD_DECO);
  const n = sh.getLastRow() - 1;
  const out = {};
  if (n > 0) sh.getRange(2, 1, n, 3).getValues().forEach((r, i) => {
    try { out[String(r[0]).trim()] = { row: i + 2, layers: JSON.parse(String(r[1]) || '[]'), t: r[2] instanceof Date ? r[2].getTime() : 0 }; } catch (e) { /* 格式錯誤就略過 */ }
  });
  return out;
}
/** 同學（或導師）→ 大頭照代號；導師是 T00 */
const keyCode = key => (key === CONFIG.TEACHER_NAME ? 'T00' : faceCode(key));
/** 大家的大頭照裝飾（只留仍然擁有、沒有過期的配件），依座號 */
function decoMap(times) {
  const today = ymd(new Date());
  const inv = {};
  invRows().forEach(x => { inv[x.id] = x; });
  const out = {}, rows = decoRows();
  Object.keys(rows).forEach(key => {
    const ok = rows[key].layers.filter(l => inv[l.inv] && inv[l.inv].owner === key && inv[l.inv].exp >= today)
      .map(l => ({ acc: inv[l.inv].acc, x: l.x, y: l.y, s: l.s, r: l.r }));
    if (ok.length) { out[keyCode(key)] = ok; if (times) times[keyCode(key)] = rows[key].t; }
  });
  return out;
}
function shopState(who) {
  try { grantRankCards(); } catch (e) { /* 排名檔有問題時不影響商店 */ }
  const today = ymd(new Date());
  const inv = invRows();
  const cat = catalog().map(a => ({ id: a.id, name: a.name, price: a.price, src: a.src || '', t: a.t || 0, creator: a.creator || '', delisted: !!a.delisted }));
  const key = who.key, c = coinsOf(key, inv);
  const psh = pointsSheet();
  const plus = psh.getLastRow() > 1 ? psh.getRange(2, 1, psh.getLastRow() - 1, 5).getValues()
    .filter(r => String(r[1]).trim() === key && Number(r[2]) > 0).slice(-20).reverse()
    .map(r => ({ date: r[0] instanceof Date ? ymd(r[0]) : String(r[0]), points: Number(r[2]), reason: String(r[4]) })) : [];
  packsFor(key).forEach(x => plus.unshift({ date: x.date, points: x.points, reason: '🧧 紅包：' + x.reason }));
  let students = [], classmates = [];
  try { students = getStudents().students; classmates = students.filter(k => k !== key); } catch (e) { /* 沒有名單 */ }
  // 可以偷的：別人身上還有效的配件；被偷紀錄：最近 14 天
  const others = {};
  inv.filter(x => x.owner && x.owner !== key && x.exp >= today).forEach(x => { (others[x.owner] = others[x.owner] || []).push({ id: x.id, acc: x.acc, name: x.name, exp: x.exp }); });
  const since = Date.now() - 14 * 86400e3;
  const stolen = spendRows().filter(x => x.use === '竊盜卡' && x.target === key && x.t >= since).map(x => ({ time: x.time, thief: x.who, name: x.note }));
  return {
    ok: true, me: key, today: today, coins: c.coins, earned: c.earned, spent: c.spent, catalog: cat, plus: plus, classmates: classmates,
    stealPrice: CONFIG.STEAL_PRICE, fireworkPrice: CONFIG.FIREWORK_PRICE, swapPrice: CONFIG.SWAP_PRICE, others: others, stolen: stolen,
    weatherPrice: CONFIG.WEATHER_PRICE, weatherDays: CONFIG.WEATHER_DAYS,
    transferPrice: CONFIG.TRANSFER_PRICE, surePrice: CONFIG.SURE_PRICE, transferDays: CONFIG.TRANSFER_DAYS, myDraw: myDrawCards(key),
    swapped: spendRows().filter(x => x.use === '交換位置卡' && x.target === key && x.t >= since).map(x => ({ time: x.time, by: x.who, note: x.note })),
    inv: inv.filter(x => x.owner === key).map(x => ({ id: x.id, acc: x.acc, name: x.name, exp: x.exp, expired: x.exp < today, note: x.note })),
    deco: (decoRows()[key] || { layers: [] }).layers,
    minus: minusOf(key), swapBan: CONFIG.SWAP_BAN_MINUS, freeSwap: freeSwapCards(key), rankCards: cardRows().filter(x => x.who === key).slice(-5).reverse(),
    adminItems: who.teacher ? adminItemList() : null,
    held: heldCards(key), sellable:sellableItems(key), giftable: Object.keys(GIFT_CARDS()), rides: ridesOf(spendRows(), key), ridePrice: RIDE_PRICE,
    penalty: c.penalty || 0, penaltyPer: CONFIG.PENALTY_PER, penaltyFrom: CONFIG.PENALTY_FROM,
    incubators: incubatorsOf(key), unlimited: !!who.teacher, income: c.income, sales: who.teacher ? null : salesOf(key, inv), createPrice: CONFIG.CREATE_PRICE,
    // 導師：全班點數一覽
    admin: who.teacher ? (() => {
      const items = itemsByStudent();
      return students.map(k => {
        const x = coinsOf(k, inv);
        return { key: k, earned: x.earned, spent: x.spent, coins: x.coins, income: x.income, penalty: x.penalty || 0, active: inv.filter(y => y.owner === k && y.exp >= today).length,
          held: items.held[k] || {}, used: items.used[k] || {} };
      });
    })() : null,
  };
}
function buyAcc(who, acc) {
  const a = catalog().find(x => x.id === acc);
  if (!a) throw new Error('沒有這個配件');
  if (a.delisted) throw new Error('這個商品已經下架了');
  withLock(() => {
    const c = coinsOf(who.key);
    if (c.coins < a.price) throw new Error('點數不夠（需要 ' + a.price + ' 點，你有 ' + c.coins + ' 點）');
    const sh = getSheet(SHEET_INV, HEAD_INV);
    sh.getRange(sh.getLastRow() + 1, 1, 1, HEAD_INV.length).setNumberFormat('@')
      .setValues([[Utilities.getUuid().slice(0, 8), who.key, a.id, a.name, String(a.price), who.key, Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm'), daysLater(CONFIG.ACC_DAYS), '']]);
  });
  return shopState(who);
}
function giftAcc(who, invId, to) {
  const students = getStudents().students;
  if (students.indexOf(to) < 0 || to === who.key) throw new Error('請選擇要送的同學');
  let gift = null;
  withLock(() => {
    const x = invRows().find(r => r.id === invId);
    if (!x || x.owner !== who.key) throw new Error('這個配件不是你的');
    if (x.exp < ymd(new Date())) throw new Error('這個配件已經過期了');
    const sh = getSheet(SHEET_INV, HEAD_INV);
    sh.getRange(x.row, 2).setValue(to);
    sh.getRange(x.row, 9).setValue('由 ' + who.key + ' 贈送');
    gift = x;
  });
  // 用飛鴿傳書通知收到禮物的人（信裡有「前往商店」按鈕）
  botMail([[to, '🎁 ' + who.key + ' 送你一個配件「' + gift.name + '」！\n有效到 ' + gift.exp + '，到「🛍 商店 → 我的配件」按「裝扮大頭照」就可以戴上。\n' + CONFIG.SITE_URL + '#tab=shop']], GIFT_BOT);
  return shopState(who);
}
function spendRows() {
  const sh = getSheet(SHEET_SPEND, HEAD_SPEND);
  const n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, HEAD_SPEND.length).getValues().map(r => ({
    t: r[0] instanceof Date ? r[0].getTime() : 0, time: r[0] instanceof Date ? Utilities.formatDate(r[0], CONFIG.TIMEZONE, 'MM/dd HH:mm') : String(r[0]),
    who: String(r[1]), points: Number(r[2]) || 0, use: String(r[3]), target: String(r[4]), note: r[5] instanceof Date ? ymd(r[5]) : String(r[5]), id: String(r[6]),
  })) : [];
}
function addSpend(who, points, use, target, note) {
  const sh = getSheet(SHEET_SPEND, HEAD_SPEND);
  sh.getRange(sh.getLastRow() + 1, 1, 1, HEAD_SPEND.length).setValues([[new Date(), who, points, use, target, note, Utilities.getUuid().slice(0, 8)]]);
}
/** 竊盜卡：花 10 點，把別人的配件變成自己的（到期日不變） */
function stealAcc(who, invId) {
  withLock(() => {
    const x = invRows().find(r => r.id === invId);
    if (!x || !x.owner || x.owner === who.key) throw new Error('找不到這個配件');
    if (x.exp < ymd(new Date())) throw new Error('這個配件已經過期了');
    const pay = payCard(who, '竊盜卡', CONFIG.STEAL_PRICE);
    const sh = getSheet(SHEET_INV, HEAD_INV);
    sh.getRange(x.row, 2).setValue(who.key);
    sh.getRange(x.row, 9).setValue('用竊盜卡從 ' + x.owner + ' 奪來');
    addSpend(who.key, pay, '竊盜卡', x.owner, x.name);
  });
  return shopState(who);
}
/** 煙火：花 1 點，放在某位同學的座位上 */
function buyFirework(who, to) {
  if (getStudents().students.indexOf(to) < 0) throw new Error('請選擇同學');
  withLock(() => {
    addSpend(who.key, payCard(who, '煙火', CONFIG.FIREWORK_PRICE), '煙火', to, '');
  });
  return shopState(who);
}
/** 交換位置卡：花 100 點，和另一位同學強制對調座位（兩個人都要已經有座位） */
function swapSeatCard(who, to) {
  if (who.teacher) throw new Error('導師沒有座位，請用「座位 → 交換位置」');
  if (to === who.key) throw new Error('請選擇另一位同學');
  withLock(() => {
    const seats = getSeats();
    const mine = Object.keys(seats).find(id => seats[id] === who.key);
    const theirs = Object.keys(seats).find(id => seats[id] === to);
    if (!mine) throw new Error('你還沒有座位，不能交換');
    if (!theirs) throw new Error(to + ' 還沒有座位，不能交換');
    const m = minusOf(who.key);
    if (m > CONFIG.SWAP_BAN_MINUS) throw new Error('你被扣的分數已經 ' + m + ' 分（超過 ' + CONFIG.SWAP_BAN_MINUS + ' 分），不能使用交換位置卡');
    const free = freeSwapCards(who.key) > 0;
    if (!free) {
      const c = coinsOf(who.key);
      if (c.coins < CONFIG.SWAP_PRICE) throw new Error('點數不夠（交換位置卡要 ' + CONFIG.SWAP_PRICE + ' 點，你有 ' + c.coins + ' 點）');
    }
    seats[mine] = to; seats[theirs] = who.key;
    writeSeats(seats);
    addSpend(who.key, free ? 0 : CONFIG.SWAP_PRICE, '交換位置卡', to, mine + ' ⇄ ' + theirs + (free ? '（免費卡）' : ''));
  });
  return shopState(who);
}
/** 創造卡：上傳 PNG 變成新商品（存在「配件」資料夾，說明欄記下創作者）；別人買了，點數算給創作者 */
function createAcc(who, name, price, data) {
  name = String(name || '').normalize('NFKC').replace(/[\\/:*?"<>|_\s]+/g, ' ').trim().slice(0, 12);
  if (!name) throw new Error('請幫商品取個名字');
  price = Math.round(Number(price));
  if (!(price >= 1 && price <= 100)) price = CONFIG.CREATE_PRICE;
  const m = String(data || '').match(/^data:image\/png;base64,(.+)$/);
  if (!m) throw new Error('請上傳 PNG 圖片');
  const bytes = Utilities.base64Decode(m[1]);
  if (bytes.length > 300000) throw new Error('圖片太大了（最多 300KB）');
  withLock(() => {
    if (!who.teacher) {
      const today = ymd(new Date());
      const n = catalog().filter(a => a.creator === who.key && ymd(new Date(a.t)) === today).length;
      if (n >= CONFIG.CREATE_PER_DAY) throw new Error('今天已經創造 ' + n + ' 個商品了，明天再來');
    }
    const f = accFolder().createFile(Utilities.newBlob(bytes, 'image/png', name + '_' + price + '.png'));
    f.setDescription(JSON.stringify({ creator: who.key }));
    CacheService.getScriptCache().remove('ACC_CATALOG');
  });
  return shopState(who);
}
/** 下架創造的商品：導師可以下架任何一個，同學只能下架自己的（已經買的人還是保有到期為止，只是看不到圖） */
/** 下架：不能再買，但已經買的人可以繼續用到到期（圖片保留，等大家都過期才刪）。
 *  remove（只有導師）：內容不適當時立刻移除圖片，並把點數退給每一位買的人 */
function delAcc(who, acc, remove) {
  const a = catalog().find(x => x.id === acc);
  if (!a || acc.indexOf('d:') !== 0) throw new Error('找不到這個商品');
  if (!who.teacher && a.creator !== who.key) throw new Error('只能下架自己創造的商品');
  if (remove && !who.teacher) throw new Error('只有導師可以移除並退點');
  const f = DriveApp.getFileById(acc.slice(2));
  if (remove) {
    withLock(() => {
      // 退點：把這個商品的每一筆購買改成 0 點、今天到期（紀錄還在）
      const sh = getSheet(SHEET_INV, HEAD_INV);
      const y = new Date(); y.setDate(y.getDate() - 1);
      invRows().filter(x => x.acc === acc).forEach(x => {
        sh.getRange(x.row, 5).setValue('0');
        sh.getRange(x.row, 8).setValue(ymd(y));
        sh.getRange(x.row, 9).setValue('導師移除商品，已退還 ' + x.price + ' 點');
      });
    });
    f.setTrashed(true);
  } else {
    let meta = {};
    try { meta = JSON.parse(f.getDescription() || '{}') || {}; } catch (e) { /* 不是 JSON */ }
    meta.delisted = true; meta.delistedBy = who.teacher ? CONFIG.TEACHER_NAME : who.key; meta.delistedAt = Date.now();
    f.setDescription(JSON.stringify(meta));
  }
  CacheService.getScriptCache().remove('ACC_CATALOG');
  return shopState(who);
}
/** 「加扣分紀錄」裡被扣的分數合計（正數） */
function minusOf(key) {
  const psh = pointsSheet();
  let m = 0;
  const rst = resetAt();
  if (psh.getLastRow() > 1) psh.getRange(2, 1, psh.getLastRow() - 1, 7).getValues().forEach(r => {
    if (String(r[1]).trim() === key && Number(r[2]) < 0 && (!rst || (r[6] instanceof Date ? r[6].getTime() : 0) >= rst)) m -= Number(r[2]);
  });
  return m;
}
// ── 值日生：班長、副班長（或導師）每天登記兩位 ──
// ── 禮物盒：導師、班長、副班長每週可以放一個；大家打開座位時從天而降、爆開、看到圖片，關掉後隨機得到煙火／小太陽卡／小雨傘卡 ──
// 禮物盒轉盤的機率（%）：煙火最高、小太陽卡和小雨傘卡比較低、裝扮配件（預設的配件，不含同學創造的）最低
const BOX_ODDS = [['煙火', 55], ['小太陽卡', 17.5], ['小雨傘卡', 17.5], ['裝扮配件', 10]];
const BOX_REWARDS = BOX_ODDS.map(x => x[0]);
function pickBoxReward() {
  let r = Math.random() * BOX_ODDS.reduce((t, x) => t + x[1], 0);
  for (let i = 0; i < BOX_ODDS.length; i++) { r -= BOX_ODDS[i][1]; if (r < 0) return BOX_ODDS[i][0]; }
  return BOX_ODDS[0][0];
}
const boxWho = who => (who.teacher ? CONFIG.TEACHER_NAME : who.role === 'G' ? '任課老師' : who.key);
function boxFolder() {
  const root = getRootFolder(), it = root.getFoldersByName('禮物盒');
  return it.hasNext() ? it.next() : root.createFolder('禮物盒');
}
function boxRows() {
  const sh = getSS().getSheetByName(SHEET_BOX);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_BOX.length).getValues().map(r => ({
    t: r[0] instanceof Date ? r[0].getTime() : 0, time: r[0] instanceof Date ? Utilities.formatDate(r[0], CONFIG.TIMEZONE, 'MM/dd HH:mm') : '',
    by: String(r[1]), file: String(r[2]), id: String(r[3]), week: String(r[4]),
  }));
}
function boxOpens() {
  const sh = getSS().getSheetByName(SHEET_BOXOPEN);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_BOXOPEN.length).getValues().map(r => ({ who: String(r[1]), id: String(r[2]), got: String(r[3]) }));
}
/** 導師、班長、副班長；每人每週一個 */
function canMakeBox(who) {
  if (!who.teacher && !(who.role === 'C' && isMonitor(who.key))) return false;
  const me = boxWho(who), week = lunchNow().week;
  return !boxRows().some(b => b.by === me && b.week === week);
}
function getGiftBoxes(who) {
  const me = boxWho(who), since = Date.now() - BOX_DAYS * 86400e3;
  const opened = {};
  boxOpens().filter(o => o.who === me).forEach(o => { opened[o.id] = o.got || '已打開'; });
  return boxRows().filter(b => b.t >= since).map(b => ({ id: b.id, by: b.by, time: b.time, t: b.t, opened: !!opened[b.id], got: opened[b.id] || '' }));
}
function createGiftBox(who, data) {
  if (!who.teacher && !(who.role === 'C' && isMonitor(who.key))) throw new Error('只有導師、班長、副班長可以放禮物盒');
  const m = String(data || '').match(/^data:image\/(jpeg|png);base64,(.+)$/);
  if (!m) throw new Error('請選一張圖片');
  const bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 400000) throw new Error('圖片太大了');
  const me = boxWho(who), week = lunchNow().week;
  withLock(() => {
    if (boxRows().some(b => b.by === me && b.week === week)) throw new Error('你這週已經放過禮物盒了，下週再來');
    const id = Utilities.getUuid().slice(0, 8);
    const f = boxFolder().createFile(Utilities.newBlob(bytes, 'image/' + m[1], '禮物盒_' + id + (m[1] === 'png' ? '.png' : '.jpg')));
    const sh = getSheet(SHEET_BOX, HEAD_BOX);
    const row = sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, HEAD_BOX.length).setValues([[new Date(), me, f.getId(), id, week]]);
    sh.getRange(row, 5).setNumberFormat('@').setValue(week);
  });
  return { ok: true, boxes: getGiftBoxes(who), canMake: false };
}
/** 打開禮物盒：回傳圖片；學生／幹部第一次打開會隨機得到一張道具卡（煙火、小太陽卡、小雨傘卡） */
/** 只讀禮物盒的圖片（預先載入用；不會打開、不會抽獎） */
function giftBoxImage(id) {
  const b = boxRows().find(x => x.id === id);
  if (!b) throw new Error('找不到這個禮物盒');
  try { const blob = DriveApp.getFileById(b.file).getBlob(); return { ok: true, img: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) }; }
  catch (e) { return { ok: true, img: '' }; }   // 圖片被刪了
}
function openGiftBox(who, id, noImg) {
  const b = boxRows().find(x => x.id === id);
  if (!b) throw new Error('找不到這個禮物盒');
  const img = noImg ? '' : giftBoxImage(id).img;   // 網頁已經預先載好圖片的話就不用再傳
  const me = boxWho(who);
  let got = '', kind = '', acc = null, bonus = false;
  withLock(() => {
    const old = boxOpens().find(o => o.who === me && o.id === id);
    if (old) return;                                         // 已經拿過了：只看圖片（轉盤可以轉著玩）
    const student = !who.teacher && who.role !== 'G';
    kind = student ? pickBoxReward() : '';
    const now = new Date();
    if (kind === '裝扮配件') {
      // 從預設的配件裡隨機一個（不含同學用創造卡做的、已下架的），和買的一樣有效 ACC_DAYS 天
      const list = catalog().filter(a => !a.creator && !a.delisted);
      if (list.length) {
        acc = list[Math.floor(Math.random() * list.length)];
        getSheet(SHEET_INV, HEAD_INV).appendRow([Utilities.getUuid().slice(0, 8), me, acc.id, acc.name, '0', '禮物盒',
          Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm'), daysLater(CONFIG.ACC_DAYS), '禮物盒（' + b.by + ' 放的）']);
        got = '裝扮配件「' + acc.name + '」';
      } else kind = '煙火';                                  // 萬一讀不到配件清單，就改成煙火
    }
    if (kind && kind !== '裝扮配件') {
      got = kind;
      const cs = getSheet(SHEET_CARDS, HEAD_CARDS);
      cs.getRange(cs.getLastRow() + 1, 1, 1, HEAD_CARDS.length).setValues([[now, me, kind, 1, '禮物盒（' + b.by + ' 放的）']]);
    }
    bonus = boxBonus(who, id);
    const sh = getSheet(SHEET_BOXOPEN, HEAD_BOXOPEN);
    sh.getRange(sh.getLastRow() + 1, 1, 1, HEAD_BOXOPEN.length).setValues([[now, me, id, got]]);
  });
  // 飛鴿傳書說明抽到了什麼
  if (got) botMail([[me, '🎁 你打開了 ' + b.by + ' 放的禮物盒，抽到' + (acc
    ? '「' + got + '」！\n已經放進「🛍 商店 → 我的配件」，有效 ' + CONFIG.ACC_DAYS + ' 天，按「裝扮大頭照」就可以戴上。'
    : '一張「' + got + '」！\n已經放進你的道具，到「🛍 商店 → 特殊道具」就可以免費使用。') + (bonus ? '\n另外獲得 3 點與一顆寵物蛋（滿額時保留待領）。' : '') + '\n' + CONFIG.SITE_URL + '#tab=shop']], GIFT_BOT);
  return { bonus: bonus, ok: true, img: img, by: b.by, got: got, kind: kind, accName: acc ? acc.name : '', accId: acc ? acc.id : '', odds: BOX_ODDS };
}

// ── 訂便當：週一～週五中午 12 點登記下週的便當；週四 12 點第一次統計、17 點提醒還沒登記的人；週五 12 點截止並通知 ──
/** 現在是第幾週、登記開不開放、哪些定時工作到期了 */
// 彈性調整（導師、總務、班長、副班長）：每一週可以「提前 1～4 天結束登記」、「訂幾天（0～10 天，超過 5 天＝連下下週一起訂）」
const LUNCH_MAX_DAYS = 10;
const WEEK_NAME = ['', '週一', '週二', '週三', '週四', '週五', '週六', '週日'];
function lunchAdj(week) { return JSON.parse(PropertiesService.getScriptProperties().getProperty('LUNCH_ADJ_' + week) || 'null') || {}; }
const dowOf = d => Number(Utilities.formatDate(d, CONFIG.TIMEZONE, 'u'));
/** 從 d 開始算第 n 個上課日（週一～五；n 從 1 開始） */
function nthWeekday(d, n) {
  let x = new Date(d.getTime()), c = 0;
  for (let i = 0; i < 40; i++, x = new Date(x.getTime() + 86400e3)) if (dowOf(x) <= 5 && ++c >= n) return x;
  return x;
}
function lunchNow(at) {
  const now = at || new Date(), tz = CONFIG.TIMEZONE;
  const dow = Number(Utilities.formatDate(now, tz, 'u')), hm = Number(Utilities.formatDate(now, tz, 'HHmm')); // 1＝週一
  const mon = new Date(now.getTime() - (dow - 1) * 86400e3);
  const week = ymd(mon), adj = lunchAdj(week);
  // 上週如果連這週之後一起訂了，這次從接下來的那一天開始
  const prev = lunchAdj(ymd(new Date(mon.getTime() - 7 * 86400e3)));
  const overlap = Math.max(0, Math.min(5, (prev.days != null ? Number(prev.days) : 5) - 5));
  const mealMon = new Date(mon.getTime() + 7 * 86400e3);
  const start = nthWeekday(mealMon, overlap + 1), defDays = 5 - overlap;
  const days = adj.days != null ? Math.max(0, Math.min(LUNCH_MAX_DAYS, Number(adj.days))) : defDays;
  const end = days ? nthWeekday(start, days) : start;
  const early = Math.max(0, Math.min(4, Number(adj.early) || 0)), cut = 5 - early;   // 截止：週五（或提前）中午 12 點
  const skip = days <= 0;
  const past = (d, h) => dow > d || (dow === d && hm >= h);
  return {
    week: week, dow: dow, hm: hm, early: early, cut: cut, days: days, defDays: defDays, overlap: overlap, skip: skip,
    start: ymd(start), cutText: WEEK_NAME[cut] + ' 12:00', cutDay: WEEK_NAME[cut],
    adjBy: adj.by || '', adjTime: adj.time || '',
    meal: skip ? '（不訂）' : Utilities.formatDate(start, tz, 'M/d') + (days > 1 ? '～' + Utilities.formatDate(end, tz, 'M/d') : '') + (days !== 5 ? '（' + days + ' 天）' : ''),
    locked: skip || past(cut, 1200),
    t1: !skip && (cut > 1 ? past(cut - 1, 1200) : past(1, 0)),       // 截止前一天中午：第一次統計（週一截止就不統計）
    t2: !skip && (cut > 1 ? past(cut - 1, 1700) : past(1, 800)),     // 截止前一天 17:00 提醒（週一截止：週一早上 8 點提醒）
  };
}
const canLunchAdj = who => who.teacher || cadreRoles(who.key).some(r => /^(總務|副?班長$)/.test(String(r).trim()));
function setLunchAdj(who, early, days) {
  if (!canLunchAdj(who)) throw new Error('只有導師、總務股長、班長、副班長可以調整便當時間');
  early = Math.floor(Number(early));
  days = Math.floor(Number(days));
  if (!(early >= 0 && early <= 4)) throw new Error('提前結束登記要是 0～4 天');
  if (!(days >= 0 && days <= LUNCH_MAX_DAYS)) throw new Error('訂便當的天數要是 0～' + LUNCH_MAX_DAYS + ' 天');
  const before = lunchNow();
  withLock(() => PropertiesService.getScriptProperties().setProperty('LUNCH_ADJ_' + before.week, JSON.stringify({
    early: early, days: days, by: who.teacher ? CONFIG.TEACHER_NAME : who.key, time: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm'),
  })));
  const L = lunchNow();
  if (L.early !== before.early || L.days !== before.days) {
    const text = L.skip ? '🍱 這次不訂便當（' + (who.teacher ? '導師' : who.key) + ' 調整）。'
      : '🍱 便當時間調整了（' + (who.teacher ? '導師' : who.key) + '）：\n這次要訂的是 ' + L.meal + '，登記在 ' + L.cutText + ' 截止' + (L.locked ? '（已經截止）' : '') + '。\n' + CONFIG.SITE_URL + '#tab=lunch';
    botMail(getStudents().students.concat([CONFIG.TEACHER_NAME]).map(k => [k, text]));
  }
  return getLunch(who);
}
function lunchRows(week) {
  const sh = getSS().getSheetByName(SHEET_LUNCH), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  const tzS = getSS().getSpreadsheetTimeZone() || CONFIG.TIMEZONE;
  sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_LUNCH.length).getValues().forEach((r, i) => {
    const w = r[0] instanceof Date ? Utilities.formatDate(r[0], tzS, 'yyyy/MM/dd') : String(r[0]).replace(/^'/, '').trim();
    if (w !== week) return;
    out[String(r[1]).trim()] = { row: i + 2, choice: String(r[2]), time: r[3] instanceof Date ? Utilities.formatDate(r[3], CONFIG.TIMEZONE, 'MM/dd HH:mm') : '', paid: r[4] === true || String(r[4]) === 'TRUE', paidBy: String(r[5]) };
  });
  return out;
}
/** 系統寄的信（寄件人是「🍱 訂便當小幫手」） */
function botMail(list, from) {
  const ignored = ignoredStudents();
  list = list.filter(entry => !ignored.has(entry[0]) && !(from === LEAVE_BOT && entry[0] === CONFIG.TEACHER_NAME));
  if (!list.length) return;
  const sh = getSheet(SHEET_MAIL, HEAD_MAIL), now = new Date();
  sh.getRange(sh.getLastRow() + 1, 1, list.length, HEAD_MAIL.length).setValues(list.map(m => [now, from || LUNCH_BOT, m[0], m[1], Utilities.getUuid().slice(0, 8), '']));
}
const treasurers = () => { try { const m = cadreMap(); return Object.keys(m).filter(k => m[k].some(r => /^總務/.test(String(r).trim()))); } catch (e) { return []; } };
/** 給 LINE 群組的報表（清楚的文字格式） */
/** 導師也訂便當：名單加上導師；導師沒登記過，預設「要」 */
function lunchWithTeacher(rows, students) {
  const T = CONFIG.TEACHER_NAME, r = Object.assign({}, rows);
  if (!r[T]) r[T] = { choice: '要', time: '', paid: false, auto: true };
  return { rows: r, people: students.concat([T]) };
}
function lunchReport(L, rows, students) {
  const W = lunchWithTeacher(rows, students);
  rows = W.rows; students = W.people;
  const yes = students.filter(k => rows[k] && rows[k].choice === '要'), no = students.filter(k => rows[k] && rows[k].choice === '不要');
  const none = students.filter(k => !rows[k]);
  const paid = yes.filter(k => rows[k].paid), unpaid = yes.filter(k => !rows[k].paid);
  const nm = k => k.replace(/^(\D*?)(\d+)/, '$1$2 ');
  return ['🍱 ' + CONFIG.CLASS_NAME + ' 便當登記（' + L.meal + '）',
    '✅ 要訂 ' + yes.length + ' 人' + (yes.length ? '：\n' + yes.map(nm).join('、') : ''),
    '❌ 不訂 ' + no.length + ' 人',
    '⚠️ 未登記 ' + none.length + ' 人' + (none.length ? '：\n' + none.map(nm).join('、') : ''),
    '💰 已繳費 ' + paid.length + '／' + yes.length + ' 人' + (unpaid.length ? '（未繳：' + unpaid.map(nm).join('、') + '）' : ''),
    '（' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm') + ' 統計）'].join('\n');
}
/** 定時工作：到了時間、這週還沒做過的才做（任何人打開 App 時檢查） */
function lunchTick() {
  const L = lunchNow(), props = PropertiesService.getScriptProperties();
  const k1 = 'LUNCH_T1_' + L.week, k2 = 'LUNCH_T2_' + L.week, k3 = 'LUNCH_T3_' + L.week;
  const need1 = L.t1 && !props.getProperty(k1), need2 = L.t2 && !L.locked && !props.getProperty(k2), need3 = L.locked && !L.skip && !props.getProperty(k3);
  if (!need1 && !need2 && !need3) return;
  withLock(() => {
    const rows = lunchRows(L.week), students = getStudents().students;
    const yes = students.filter(k => rows[k] && rows[k].choice === '要'), no = students.filter(k => rows[k] && rows[k].choice === '不要');
    const none = students.filter(k => !rows[k]);
    if (L.t1 && !props.getProperty(k1)) {   // 週四中午：第一次統計（畫面上會顯示）
      props.setProperty(k1, JSON.stringify({ time: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm'), yes: yes.length, no: no.length, none: none.length }));
    }
    if (L.t2 && !L.locked && !props.getProperty(k2)) { // 週四 17:00：提醒還沒登記的人
      botMail(none.map(k => [k, '🍱 你還沒登記 ' + L.meal + ' 要不要訂便當！\n請在' + L.cutDay + '中午 12 點前，到 App 的「🍱 便當」登記「要」或「不要」。\n' + CONFIG.SITE_URL + '#tab=lunch']));   // 最後一行是連結：信裡會變成「前往訂便當」按鈕
      props.setProperty(k2, '1');
    }
    if (L.locked && !L.skip && !props.getProperty(k3)) { // 週五 12:00（或提前）：截止，通知總務和有訂的同學
      const report = lunchReport(L, rows, students);
      botMail(treasurers().concat([CONFIG.TEACHER_NAME]).map(k => [k, '📋 本週便當登記已截止，以下是統計（可以複製傳到 LINE 群組）：\n\n' + report]));
      botMail(yes.map(k => [k, '🍱 你登記了 ' + L.meal + ' 的便當。\n請在今天（' + L.cutDay + '）放學前把便當費交給總務，逾時未交會取消訂餐喔！\n🪙 請繳交剛好的金額，不要讓總務還要準備零錢找你，貼心減輕幹部工作量！']));
      props.setProperty(k3, '1');
    }
  });
}
function getLunch(who) {
  try { lunchTick(); } catch (e) { Logger.log('訂便當定時工作失敗：' + e); }
  const L = lunchNow(), rows = lunchRows(L.week), students = getStudents().students;
  const effective=lunchWithTeacher(rows,students), W=effective.rows;
  const first = PropertiesService.getScriptProperties().getProperty('LUNCH_T1_' + L.week);
  return {
    ok: true, week: L.week, meal: L.meal, locked: L.locked, first: first ? JSON.parse(first) : null,
    early: L.early, cut: L.cut, cutText: L.cutText, days: L.days, defDays: L.defDays, overlap: L.overlap, skip: L.skip, start: L.start, adjBy: L.adjBy, adjTime: L.adjTime,
    canAdj: canLunchAdj(who), maxDays: LUNCH_MAX_DAYS,
    rows: effective.people.map(k => { return { key: k, choice: W[k] ? W[k].choice : '', paid: W[k] ? W[k].paid : false, time: W[k] ? W[k].time : '', auto: !!(W[k] && W[k].auto) }; }),
    me: who.teacher ? CONFIG.TEACHER_NAME : who.key, canPay: !who.teacher && treasurers().indexOf(who.key) >= 0,   // 只有總務股長可以勾繳費（導師不行）
    report: lunchReport(L, rows, students),
    change: changeView(who), canChange: canChange(who),
    recipient: controlRead('LUNCH_RECIPIENT:' + (who.teacher ? CONFIG.TEACHER_NAME : who.key), ''),
  };
}
/** 最近 21 天的歷史訂餐週，保留當時名單與繳費狀態供唯讀查閱。 */
function getLunchHistory(who) {
  if(who.role==='G')throw new Error('請使用班級帳號');
  const today=ymd(new Date()), monday=scoreWeek(), since=dutyDateAdd(today,-21);
  const people=getStudents(true).students;
  const history=[];
  for(let week=dutyDateAdd(monday,-7);dutyDateAdd(week,4)>=since;week=dutyDateAdd(week,-7)){
    const orders=lunchRows(week);
    if(!Object.keys(orders).length)continue;
    const plan=lunchNow(Utilities.parseDate(week,CONFIG.TIMEZONE,'yyyy/MM/dd'));
    const effective=lunchWithTeacher(orders,people);
    const keys=[...new Set([...effective.people,...Object.keys(orders)])];
    history.push({week,meal:plan.meal,rows:keys.map(key=>{
      const row=effective.rows[key];
      return {key,choice:row?.choice||'',paid:!!row?.paid,time:row?.time||'',auto:!!row?.auto};
    })});
  }
  return {ok:true,history,since};
}
function getFeatureNotes(who) {
  if(!who.teacher)throw new Error('只有導師可以查看修改備忘');
  const sh=getSS().getSheetByName('修改備忘');
  const rows=!sh || sh.getLastRow()<2 ? [] : sh.getRange(2,1,sh.getLastRow()-1,5).getValues();
  return {ok:true,notes:rows.filter(r=>r[0] && r[3]!=='已刪除').map(r=>({id:String(r[0]),created:timeOf(r[1]),text:String(r[2]),done:r[3]==='已完成',version:timeOf(r[4])})).sort((a,b)=>b.created-a.created)};
}
function saveFeatureNote(who,req) {
  if(!who.teacher)throw new Error('只有導師可以編輯修改備忘');
  const text=String(req.text||'').trim();
  if(!text || text.length>2000)throw new Error('備忘請輸入 1～2000 個字');
  withLock(()=>{
    const sh=getSheet('修改備忘',['編號','建立時間','內容','狀態','更新時間']);
    const rows=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,5).getValues():[];
    const id=String(req.id||'').slice(0,80),index=rows.findIndex(r=>String(r[0])===id);
    const status=req.removed===true?'已刪除':req.done===true?'已完成':'待修改',now=new Date();
    if(index>=0){
      if(Number(req.version)!==timeOf(rows[index][4]))throw new Error('備忘已在其他裝置更新，請重新開啟後再修改');
      sh.getRange(index+2,3,1,3).setValues([[text,status,now]]);
    }else{
      if(req.version)throw new Error('找不到這則備忘');
      sh.appendRow([id||Utilities.getUuid(),now,text,status,now]);
    }
  });
  return getFeatureNotes(who);
}
function setLunchRecipient(who, key) {
  const me = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  if (who.role==='G' || (!who.teacher && !getStudents().students.includes(me))) throw new Error('請先登入班級帳號');
  key = String(key || '');
  if (key && (key===me || !getStudents().students.includes(key))) throw new Error('請選擇其他仍參與班務的同學');
  controlSave('LUNCH_RECIPIENT:' + me, key);
  return getLunch(who);
}
/** 回推實際供餐週，包含跨兩週訂餐與零天停訂設定。 */
function lunchOrdersForDay(day) {
  if (!dutySchoolDay(day)) return [];
  const date=Utilities.parseDate(day,CONFIG.TIMEZONE,'yyyy/MM/dd');
  const monday=dutyDateAdd(day,1-dowOf(date)), orders=new Set(), students=getStudents().students;
  for (const offset of [-14,-7]) {
    const week=dutyDateAdd(monday,offset);
    const plan=lunchNow(Utilities.parseDate(week,CONFIG.TIMEZONE,'yyyy/MM/dd'));
    if (plan.skip || day<plan.start) continue;
    const start=Utilities.parseDate(plan.start,CONFIG.TIMEZONE,'yyyy/MM/dd');
    const end=ymd(nthWeekday(start,plan.days));
    if (day>end) continue;
    const rows=lunchRows(week);
    students.forEach(key=>{if(rows[key]?.choice==='要')orders.add(key);});
  }
  return [...orders];
}
function lunchDonationsForDay(day, records, orders) {
  const absent=new Set();
  records.filter(x=>x.status!=='已取消' && x.type!=='曠課').forEach(x=>{
    if(leavePeriodsOn(x,day).includes(4))absent.add(x.key);
  });
  const students=new Set(getStudents().students);
  return orders.filter(key=>students.has(key) && absent.has(key)).map(key=>{
    const preferred=controlRead('LUNCH_RECIPIENT:'+key,'');
    return {key,recipient:preferred && students.has(preferred) && !absent.has(preferred) && preferred!==key ? preferred : '',date:day};
  });
}
function setLunch(who, choice) {
  if (choice !== '要' && choice !== '不要') throw new Error('請選「要」或「不要」');
  const me = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  const L = lunchNow();
  if (L.skip) throw new Error('這次不訂便當');
  if (L.locked) throw new Error('本週登記已經在' + L.cutText + '截止了，下週一再開放');
  withLock(() => {
    const sh = getSheet(SHEET_LUNCH, HEAD_LUNCH), cur = lunchRows(L.week)[me];
    if (cur) sh.getRange(cur.row, 3, 1, 2).setValues([[choice, new Date()]]);
    else {
      const row = sh.getLastRow() + 1;
      sh.getRange(row, 1).setNumberFormat('@');   // 先設成文字，週次才不會被變成日期
      sh.getRange(row, 1, 1, HEAD_LUNCH.length).setValues([[L.week, me, choice, new Date(), false, '']]);
    }
  });
  return getLunch(who);
}
/** 總務（和導師）勾選誰已經繳餐費（截止後也可以勾） */
function setLunchPaid(who, key, paid) {
  if (who.teacher || treasurers().indexOf(who.key) < 0) throw new Error('只有總務股長可以登記繳費');
  const L = lunchNow();
  withLock(() => {
    let cur = lunchRows(L.week)[key];
    if (!cur && key === CONFIG.TEACHER_NAME) {
      const sh = getSheet(SHEET_LUNCH, HEAD_LUNCH), row = sh.getLastRow() + 1;
      sh.getRange(row, 1).setNumberFormat('@');
      sh.getRange(row, 1, 1, HEAD_LUNCH.length).setValues([[L.week, key, '要', new Date(), false, '']]);
      cur = lunchRows(L.week)[key];
    }
    if (!cur || cur.choice !== '要') throw new Error('這位同學沒有訂便當');
    getSheet(SHEET_LUNCH, HEAD_LUNCH).getRange(cur.row, 5, 1, 2).setValues([[paid, paid ? mailName(who) + ' ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm') : '']]);
  });
  return getLunch(who);
}

// ── 📅 課表：導師在 App 用試算表網址或檔案更新（App 先讀成表格，這裡只存表格內容）；全班都看得到 ──
// 存在好幾個 Script Property（每個最多 9KB）：TIMETABLE_N＝份數，TIMETABLE_0、_1…
function ttRead() {
  const P = PropertiesService.getScriptProperties(), n = Number(P.getProperty('TIMETABLE_N') || 0);
  if (!n) { const old = P.getProperty('TIMETABLE'); return old ? JSON.parse(old) : null; }
  let s = '';
  for (let i = 0; i < n; i++) s += P.getProperty('TIMETABLE_' + i) || '';
  try { return JSON.parse(s); } catch (e) { return null; }
}
function getTimetable() {
  const tt = ttRead();
  return { ok: true, tt: tt, helpers: courseHelperMap(), posts: coursePosts() };
}
function setTimetable(who, tt) {
  if (!who.teacher) throw new Error('只有導師可以更新課表');
  const cell = c => String(c == null ? '' : c).slice(0, 120);
  const g = a => (Array.isArray(a) ? a : []).slice(0, 40).map(r => (Array.isArray(r) ? r : []).slice(0, 30).map(cell));
  const sheets = (Array.isArray(tt.sheets) ? tt.sheets : tt.grid ? [{ name: '課表', grid: tt.grid }] : []).slice(0, 6)
    .map(x => Object.assign({ name: String(x.name || '課表').slice(0, 40), grid: g(x.grid) }, x.bg ? { bg: g(x.bg) } : {}))
    .filter(x => x.grid.length);
  if (!sheets.length) throw new Error('課表是空的');
  const s = JSON.stringify({ sheets: sheets, src: String(tt.src || '').slice(0, 300), t: Date.now() });
  if (s.length > 60000) throw new Error('課表太大了（請刪掉多餘的分頁、欄和列）');
  const P = PropertiesService.getScriptProperties(), n = Math.ceil(s.length / 8000);
  for (let i = 0; i < n; i++) P.setProperty('TIMETABLE_' + i, s.slice(i * 8000, (i + 1) * 8000));
  P.setProperty('TIMETABLE_N', String(n));
  return getTimetable();
}
// ── 📚 課程的小老師與公告：點課表上的課程可以看到；小老師（和導師）可以發公告 ──
const SHEET_CPOST = '課程公告';
const HEAD_CPOST = ['編號', '課程', '內容', '發布人', '時間', '狀態'];
const courseKey = c => String(c || '').replace(/\s+/g, '').slice(0, 30);
const subseq = (a, b) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length; };
/** 導師手動設定的小老師：{ 課程: [學生] } */
function courseHelperMap() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('TT_HELPERS') || '{}'); } catch (e) { return {}; }
}
/** 這門課的小老師：導師設定的優先；沒設定就看幹部名單裡「○○小老師」的職位（國文小老師 → 國語文） */
function courseHelpers(course) {
  const c = courseKey(course), man = courseHelperMap();
  if (man[c]) return man[c];
  let roles = {};
  try { roles = rosterSheet() ? cadreMap() : {}; } catch (e) { roles = {}; }
  const out = [];
  Object.keys(roles).forEach(k => roles[k].forEach(r => { const m = String(r).match(/^(.+?)小老師/); if ((m && subseq(m[1], c)) || courseRoleRule(c, r)) out.push(k); }));
  return out.filter((k, i) => out.indexOf(k) === i);
}
/** 有些課的小老師就是某個股長：體育課＝體育股長、康樂股長 */
function courseRoleRule(course, role) {
  return /體育/.test(course) && /^(體育|康樂)(股長)?$/.test(String(role).trim());
}
function setCourseHelpers(who, course, keys) {
  if (!who.teacher) throw new Error('只有導師可以設定小老師');
  const c = courseKey(course);
  if (!c) throw new Error('請選課程');
  const all = getStudents().students, ok = (Array.isArray(keys) ? keys : []).map(String).filter(k => all.indexOf(k) >= 0);
  withLock(() => {
    const m = courseHelperMap();
    if (ok.length) m[c] = ok; else delete m[c];   // 清空＝改回看幹部名單
    PropertiesService.getScriptProperties().setProperty('TT_HELPERS', JSON.stringify(m));
  });
  return getTimetable();
}
function coursePosts() {
  const sh = getSS().getSheetByName(SHEET_CPOST);
  if (!sh || sh.getLastRow() < 2) return [];
  const since = Date.now() - 90 * 864e5;
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_CPOST.length).getValues()
    .filter(r => r[0] && r[4] instanceof Date && r[4].getTime() >= since && String(r[5]) !== '刪除')
    .map(r => ({ id: String(r[0]), course: String(r[1]), text: String(r[2]), by: String(r[3]), t: r[4].getTime(), time: Utilities.formatDate(r[4], CONFIG.TIMEZONE, 'MM/dd HH:mm') }))
    .slice(-300);
}
function postCourse(who, course, text) {
  const c = courseKey(course), me = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  text = String(text || '').trim().slice(0, 500);
  if (!c) throw new Error('請選課程');
  if (!text) throw new Error('請寫公告內容');
  if (!who.teacher && courseHelpers(c).indexOf(who.key) < 0) throw new Error('只有這門課的小老師（和導師）可以發公告');
  withLock(() => {
    const sh = textSheet(SHEET_CPOST, HEAD_CPOST, [1, 2, 3, 4, 6]), at = sh.getLastRow() + 1;
    sh.getRange(at, 1, 1, HEAD_CPOST.length).setValues([[Utilities.getUuid().slice(0, 8), c, text, me, new Date(), '']]);
    sh.getRange(at, 5).setNumberFormat('yyyy/mm/dd hh:mm');
  });
  return getTimetable();
}
function delCoursePost(who, id) {
  const me = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  withLock(() => {
    const sh = getSS().getSheetByName(SHEET_CPOST);
    if (!sh || sh.getLastRow() < 2) throw new Error('找不到這則公告');
    const v = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues(), i = v.findIndex(r => String(r[0]) === String(id));
    if (i < 0) throw new Error('找不到這則公告');
    if (!who.teacher && String(v[i][3]) !== me) throw new Error('只能刪自己發的公告');
    sh.getRange(i + 2, 6).setValue('刪除');
  });
  return getTimetable();
}
// ── 💸 便當零錢帳：總務收便當費時來不及找零，先記「欠同學多少元」，還錢時再記一筆；不分週，一直累計到還清 ──
const SHEET_CHANGE = '便當零錢帳';
const HEAD_CHANGE = ['編號', '同學', '金額', '類型', '時間', '登記人', '說明'];
const changeSheet = () => textSheet(SHEET_CHANGE, HEAD_CHANGE, [1, 2, 4, 6, 7]);
function changeRows() {
  const sh = getSS().getSheetByName(SHEET_CHANGE);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_CHANGE.length).getValues().filter(r => r[0]).map(r => ({
    id: String(r[0]), key: String(r[1]), amt: Number(r[2]) || 0, kind: String(r[3]), t: r[4] instanceof Date ? r[4].getTime() : 0,
    time: r[4] instanceof Date ? Utilities.formatDate(r[4], CONFIG.TIMEZONE, 'MM/dd HH:mm') : '', by: String(r[5]), note: String(r[6]),
  }));
}
/** 每位同學目前還被欠多少元（欠 − 還） */
function changeBal(rows) {
  const bal = {};
  (rows || changeRows()).forEach(x => { bal[x.key] = (bal[x.key] || 0) + (x.kind === '還' ? -x.amt : x.amt); });
  Object.keys(bal).forEach(k => { if (bal[k] <= 0) delete bal[k]; });
  return bal;
}
const canChange = who => who.teacher || treasurers().indexOf(who.key) >= 0;
/** 總務記一筆：kind＝owe（欠同學）或 repay（還同學）；可以同時勾「已繳費」 */
function lunchChange(who, key, amount, kind, note, paid) {
  if (!canChange(who)) throw new Error('只有總務股長可以記零錢帳');
  key = String(key || '');
  if (getStudents().students.indexOf(key) < 0 && key !== CONFIG.TEACHER_NAME) throw new Error('請選一位同學');
  const amt = Math.round(Number(amount));
  if (!(amt >= 1 && amt <= 2000)) throw new Error('金額要在 1～2000 元之間');
  if (kind !== 'owe' && kind !== 'repay') throw new Error('請選「欠」或「還」');
  let left = 0;
  withLock(() => {
    const now = changeBal()[key] || 0;
    if (kind === 'repay' && amt > now) throw new Error('目前只欠他 ' + now + ' 元，不能還 ' + amt + ' 元');
    const sh = changeSheet(), at = sh.getLastRow() + 1;
    sh.getRange(at, 1, 1, HEAD_CHANGE.length).setValues([[Utilities.getUuid().slice(0, 8), key, amt, kind === 'owe' ? '欠' : '還', new Date(), mailName(who), String(note || '').slice(0, 60)]]);
    sh.getRange(at, 5).setNumberFormat('yyyy/mm/dd hh:mm');
    left = now + (kind === 'owe' ? amt : -amt);
  });
  if (paid) { try { setLunchPaid(who, key, true); } catch (e) { /* 這週沒訂便當就不用勾 */ } }
  if (key !== CONFIG.TEACHER_NAME) botMail([[key, kind === 'owe'
    ? '💸 總務收便當費時，還沒找你零錢：先欠你 ' + amt + ' 元（目前一共欠你 ' + left + ' 元），之後會還你。\n' + CONFIG.SITE_URL + '#tab=lunch'
    : '💸 總務還你 ' + amt + ' 元零錢' + (left > 0 ? '（還欠你 ' + left + ' 元）' : '，已經全部還清了！') + '\n' + CONFIG.SITE_URL + '#tab=lunch']]);
  return getLunch(who);
}
/** getLunch 用：總務、導師看全部；同學只看自己被欠多少 */
function changeView(who) {
  const rows = changeRows(), bal = changeBal(rows);
  if (canChange(who)) return { bal: bal, log: rows.slice(-30).reverse().map(x => ({ key: x.key, amt: x.amt, kind: x.kind, time: x.time, by: x.by, note: x.note })) };
  const me = who.teacher ? CONFIG.TEACHER_NAME : who.key, o = {};
  if (bal[me]) o[me] = bal[me];
  return { bal: o, log: [] };
}

// ── 📥 各項作業與繳交資料追蹤：導師、幹部（小老師）設定繳交項目和時間，勾選誰交了；逾期標示、LINE 報表、站內信提醒 ──
const SHEET_HW = '繳交追蹤';
const HEAD_HW = ['編號', '名稱', '建立者', '開始', '截止', '對象', '說明', '已交', '建立時間', '狀態', '交給', '指定名單', '結束收件時間', '結案資料'];
const HW_BOT = '📥 繳交提醒';
const HW_TARGET = { all: '全班', data: '資料科', mm: '多媒科', custom: '指定同學' };
const hwSheet = () => textSheet(SHEET_HW, HEAD_HW, [1, 2, 3, 6, 7, 8, 10, 11, 12]);
const canHw = who => !!(who.teacher || who.role === 'C' || cadreRoles(who.key).length);
function hwRows() {
  const sh = getSS().getSheetByName(SHEET_HW);
  if (!sh || sh.getLastRow() < 2) return [];
  const ms = v => (v instanceof Date ? v.getTime() : Number(v) || 0);
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_HW.length).getValues().map((r, i) => {
    let done = {}, list = [], finalized = null;
    try { done = JSON.parse(r[7] || '{}') || {}; } catch (e) { /* 壞掉就當作沒人交 */ }
    try { list = JSON.parse(r[11] || '[]') || []; } catch (e) { /* 沒有指定名單 */ }
    try { finalized = JSON.parse(r[13] || 'null'); } catch (e) { /* 舊版尚未結案 */ }
    return { row: i + 2, id: String(r[0]), name: String(r[1]), by: String(r[2]), start: ms(r[3]), end: ms(r[4]), target: String(r[5]) || 'all', note: String(r[6]), done: done, t: ms(r[8]), status: String(r[9]),
      to: String(r[10] || '') || String(r[2]), list: list, finalized: finalized, closedAt: ms(r[12]) };
  }).filter(x => x.id && x.status !== '刪除');
}
function hwTargets(target, students, list) {
  students = students || getStudents().students;
  return students.filter(k => target === 'custom' ? (list || []).indexOf(k) >= 0 : target === 'data' ? /^料/.test(k) : target === 'mm' ? /^多/.test(k) : true);
}
// 全部繳交且已截止：從截止／最後補交日較晚者起，保留兩個曆月。
function homeworkArchiveAt(item, students) {
  const people = hwTargets(item.target, students, item.list);
  if (people.some(k => !item.done[k])) return 0;
  const at = Math.max(item.end, ...people.map(k => Number(item.done[k]) || 0));
  const d = new Date(at), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + 2);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d.getTime();
}
const HW_ARCHIVE_HEAD = ['項目編號', '扣分計算紀錄'];
function homeworkArchivedRows() {
  const sheet = getSS().getSheetByName('繳交扣分封存');
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().map(r => {
    try { return JSON.parse(r[1]); } catch (e) { return null; }
  }).filter(Boolean);
}
function homeworkCleanup() {
  withLock(() => {
    const students = getStudents().students, now = Date.now();
    const expired = hwRows().filter(x => { const at = homeworkArchiveAt(x, students); return at && at <= now; });
    if (!expired.length) return;
    const archive = textSheet('繳交扣分封存', HW_ARCHIVE_HEAD, [1, 2]);
    const saved = new Set(homeworkArchivedRows().map(x => x.id));
    expired.sort((a,b) => b.row-a.row).forEach(x => {
      // 刪除收件項目前先保留必要計分資料，避免自動清理使歷史扣分消失。
      if (!saved.has(x.id)) {
        const record = {id:x.id,name:x.name,to:x.to,end:x.end,target:'custom',list:hwTargets(x.target,students,x.list),done:x.done,closedAt:x.closedAt,finalized:x.finalized};
        archive.appendRow([x.id, JSON.stringify(record)]); saved.add(x.id);
      }
      hwSheet().deleteRow(x.row);
    });
  });
}
function getHomework(who) {
  homeworkCleanup();
  const rows = hwRows(), canManage = canHw(who);
  const mgr = canManage || rows.some(x => x.to === who.key), me = who.teacher ? '' : who.key, students = getStudents().students;
  const prior=new Set(controlRead('HW_PRIOR_ITEMS',[]));
  const items = rows.map(x => {
    const people = hwTargets(x.target, students, x.list);
    const base = { finalized:!!x.finalized, legacyClosedAt:x.finalized ? x.finalized.legacyClosedAt : x.closedAt, finalAt:x.finalized ? x.finalized.at : 0, finalMissing:x.finalized ? x.finalized.missing.length : 0, myFinalPenalty:!!(x.finalized && x.finalized.missing.includes(me)), archiveAt:homeworkArchiveAt(x,students), closedAt:x.closedAt, canClose:!!who.teacher && !x.finalized, previousTerm:prior.has(x.id),id: x.id, name: x.name, by: x.by, to: x.to, start: x.start, end: x.end, target: x.target, note: x.note, total: people.length, n: people.filter(k => x.done[k]).length, mine: x.by === (who.teacher ? CONFIG.TEACHER_NAME : who.key) || !!who.teacher };
    if (canManage || x.to === me) return Object.assign(base, { people: people, done: x.done, list: x.list });
    if (people.indexOf(me) < 0) return null;
    return Object.assign(base, { forMe: true, myDone: x.done[me] || 0 });
  }).filter(Boolean).sort((a, b) => a.end - b.end);
  return { ok: true, items: items, manager: mgr, canReset:!!who.teacher, termResetAt:Number(PropertiesService.getScriptProperties().getProperty('HW_TERM_RESET_AT')||0), me: me, now: Date.now(), ver: 3 };   // ver 2：支援「交給誰」「指定同學」
}
function resetHomeworkTerm(who) {
  if(!who.teacher)throw new Error('只有導師可以啟動新學期重新計算');
  withLock(()=>{
    const prior=new Set(controlRead('HW_PRIOR_ITEMS',[]));hwRows().concat(homeworkArchivedRows()).forEach(x=>prior.add(x.id));
    controlSave('HW_PRIOR_ITEMS',[...prior]);PropertiesService.getScriptProperties().setProperty('HW_TERM_RESET_AT',String(Date.now()));
    controlAudit(who,'繳交新學期重新計算','','前學期 '+prior.size+' 個項目解除扣分，紀錄保留');
  });return getHomework(who);
}
function saveHomework(who, it) {
  if (!canHw(who)) throw new Error('只有導師和幹部可以設定繳交項目');
  const name = String(it.name || '').trim().slice(0, 40), start = Number(it.start), end = Number(it.end);
  const target = HW_TARGET[it.target] ? it.target : 'all', note = String(it.note || '').trim().slice(0, 200);
  const students = getStudents().students;
  const list = target === 'custom' ? (it.list || []).map(String).filter((k, i, a) => students.indexOf(k) >= 0 && a.indexOf(k) === i) : [];
  if (target === 'custom' && !list.length) throw new Error('請選擇要交的同學');
  const to = String(it.to || '') === CONFIG.TEACHER_NAME || students.indexOf(String(it.to || '')) >= 0 ? String(it.to) : '';
  if (!name) throw new Error('請輸入繳交項目的名稱');
  if (!(start > 0 && end > start)) throw new Error('截止時間要在開始時間之後');
  const by = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  withLock(() => {
    const sh = hwSheet();
    if (it.id) {
      const x = hwRows().find(r => r.id === String(it.id));
      if (!x) throw new Error('找不到這個項目');
      if (x.finalized) throw new Error('已結案，不能修改收件項目');
      if (!who.teacher && x.by !== by) throw new Error('只有建立的人和導師可以修改');
      sh.getRange(x.row, 2).setValue(name);
      sh.getRange(x.row, 4, 1, 4).setValues([[new Date(start), new Date(end), target, note]]);
      sh.getRange(x.row, 11, 1, 2).setValues([[to || x.to, JSON.stringify(list)]]);
    } else {
      const at = sh.getLastRow() + 1;
      sh.getRange(at, 1, 1, HEAD_HW.length).setValues([[Utilities.getUuid().slice(0, 8), name, by, new Date(start), new Date(end), target, note, '{}', new Date(), '', to || by, JSON.stringify(list), '', '']]);
      if (!sh.getRange(1, 11).getValue()) sh.getRange(1, 11, 1, 2).setValues([['交給', '指定名單']]).setFontWeight('bold').setBackground('#ede7fb');   // 舊的工作表補上欄位名稱
      sh.getRange(at, 4, 1, 2).setNumberFormat('yyyy/mm/dd hh:mm');
    }
  });
  return getHomework(who);
}
function delHomework(who, id) {
  const by = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  withLock(() => {
    const x = hwRows().find(r => r.id === String(id));
    if (!x) throw new Error('找不到這個項目');
    if (!who.teacher && x.by !== by) throw new Error('只有建立的人和導師可以刪除');
    hwSheet().getRange(x.row, 10).setValue('刪除');
  });
  return getHomework(who);
}
/** 勾選誰交了：changes＝{ 同學: true/false }（記下勾選的時間，用來判斷是不是遲交） */
function markHomework(who, id, changes) {
  withLock(() => {
    const x = hwRows().find(r => r.id === String(id));
    if (!x) throw new Error('找不到這個項目');
    if (!canHw(who) && x.to !== who.key) throw new Error('只有導師、幹部和收件人可以勾選');
    if (x.finalized) throw new Error('此項目已結案，不再收件');
    const now = Date.now();
    Object.keys(changes || {}).forEach(k => { if (changes[k]) { if (!x.done[k]) x.done[k] = now; } else delete x.done[k]; });
    hwSheet().getRange(x.row, 8).setValue(JSON.stringify(x.done));
  });
  return getHomework(who);
}
/** 逾期扣分：截止後還沒交（或晚交），每一天（不滿一天算一天）扣 HW_LATE_PER 分；持續計算到繳交為止；只有繳交新學期重算才解除舊項目 */
function homeworkCollection(who, request) {
  withLock(() => {
    const item = hwRows().find(row => row.id === String(request.id));
    if (!item) throw new Error('找不到這個項目');
    const sheet = hwSheet();
    if (request.close === true) {
      if (!who.teacher) throw new Error('只有導師可以結案');
      if (!item.finalized) {
        const at = Date.now(), missing = hwTargets(item.target, null, item.list).filter(k => !item.done[k]);
        // 一次儲存結案時間與未交快照：重送請求不會重複加扣。
        sheet.getRange(1, 13, 1, 2).setValues([[HEAD_HW[12], HEAD_HW[13]]]);
        sheet.getRange(item.row, 13, 1, 2).setValues([[new Date(at), JSON.stringify({at:at,missing:missing,legacyClosedAt:item.closedAt || 0})]]);
      }
    } else {
      if (!who.teacher) throw new Error('只有導師可以更改收件人');
      const collector = String(request.to || '');
      if (collector !== CONFIG.TEACHER_NAME && !getStudents().students.includes(collector)) throw new Error('請選擇收件人');
      sheet.getRange(item.row, 11).setValue(collector);
    }
  });
  return getHomework(who);
}

function homeworkLateDays(item, stop) {
  const end = item.closedAt ? Math.min(item.end, item.closedAt) : item.end;
  const regular = Math.max(0, Math.ceil((Math.min(stop, item.closedAt || stop) - end) / 864e5));
  const doubled = item.closedAt ? Math.max(0, Math.ceil((stop - item.closedAt) / 864e5)) : 0;
  return {total:Math.max(0, Math.ceil((stop - end) / 864e5)), weighted:regular + 2 * doubled};
}

function hwLatePenalties(rst, asOf) {
  const per = Number(CONFIG.HW_LATE_PER) || 0.2, students = getStudents().students;
  const now = Math.min(Date.now(), asOf === undefined ? Infinity : asOf), out = [];
  const prior = new Set(controlRead('HW_PRIOR_ITEMS', []));
  const seen = new Set();
  hwRows().concat(homeworkArchivedRows()).forEach(x => {
    if (!x.end || prior.has(x.id) || seen.has(x.id)) return;
    seen.add(x.id);
    const final = x.finalized && x.finalized.at <= now ? x.finalized : null;
    const legacyAt = x.finalized ? x.finalized.legacyClosedAt : x.closedAt;
    hwTargets(x.target, students, x.list).forEach(k => {
      const stop = Math.min(x.done[k] || now, now, final ? final.at : Infinity);
      const {total:days, weighted} = homeworkLateDays(Object.assign({}, x, {closedAt:legacyAt}), stop);
      const extra = final && final.missing.includes(k) ? 3 : 0;
      if (days <= 0 && !extra) return;
      out.push({ key:k, days:days, p:-Math.round((weighted*per+extra)*100)/100, extra:extra, finalized:!!final, name:x.name, to:x.to, end:x.end, done:!!x.done[k] && x.done[k]<=now });
    });
  });
  return out;
}
function homeworkPenaltyText(x) {
  return '「' + x.name + '」' + (x.done ? '遲交 ' : '逾期未交 ') + x.days + ' 天' + (x.extra ? '；結案未交一次扣 3 分' : '') + (x.finalized ? '（已結案，停止每日扣分）' : '');
}
/** 發站內信提醒還沒交的同學（同一個項目 10 分鐘內只能發一次） */
function remindHomework(who, id) {
  const x = hwRows().find(r => r.id === String(id));
  if (!x) throw new Error('找不到這個項目');
  if (!canHw(who) && x.to !== who.key) throw new Error('只有導師、幹部和收件人可以提醒');
  if (x.finalized) throw new Error('已結案，不再收件或提醒補交');
  const cache = CacheService.getScriptCache(), ck = 'hw:remind:' + x.id;
  if (cache.get(ck)) throw new Error('10 分鐘內已經提醒過了，請稍後再發');
  const deadline = x.closedAt ? Math.min(x.end,x.closedAt) : x.end;
  const late = Date.now() > deadline, when = Utilities.formatDate(new Date(deadline), CONFIG.TIMEZONE, 'MM/dd HH:mm');
  const miss = hwTargets(x.target, null, x.list).filter(k => !x.done[k]);
  if (!miss.length) throw new Error('大家都交了，不用提醒');
  const from = who.teacher ? '導師' : who.key;
  botMail(miss.map(k => [k, '📥 ' + from + ' 提醒你：「' + x.name + '」' + (late ? '已經在 ' + when + ' 截止了，你還沒交，請盡快補交！（每逾期一天扣 ' + (Number(CONFIG.HW_LATE_PER) || 0.2) + ' 分）' : '要在 ' + when + ' 前繳交，你還沒交喔！（超過截止每天扣 ' + (Number(CONFIG.HW_LATE_PER) || 0.2) + ' 分）') + '\n請交給：' + (x.to === CONFIG.TEACHER_NAME ? '導師' : x.to) + (x.note ? '\n說明：' + x.note : '') + '\n' + CONFIG.SITE_URL + '#tab=hw']), HW_BOT);
  cache.put(ck, '1', 600);
  return { ok: true, sent: miss.length };
}

// ── 🐾 班級寵物：同學被加分 → 從座位蹦出一顆寵物蛋（每人每天最多一顆）→ 1 天後孵化（滿血 10 HP）；
//    每天扣 1 HP，同學在商店買罐罐（1 點）餵食 +1 HP；0 HP 就升天。外觀由被加分的同學上傳（PNG 去背），沒上傳就是貓咪 ──
const SHEET_PET = '班級寵物';
const HEAD_PET = ['編號', '主人', '原因', '生蛋時間', '孵化時間', '名字', '圖片', '飽足度', '上次扣血日', '狀態', '離開時間', '最近餵食', '上限', '孵化結果'];
const PET_BOT = '🐾 班級寵物';
const PET = { HATCH_H: 24, MAX_HP: 10, FOOD: 1, HATCH_OK: 0.1 };   // HATCH_OK：孵出真正寵物的機率（其他會孵出奇怪的東西然後離開）
// 孵化失敗時會孵出的東西（畫面上的動畫和文字在 js/pets.js 的 GONE）
const PET_GONE = ['bird', 'butterfly', 'mary', 'jesus', 'buddha', 'oldman', 'bento', 'ferrari', 'balloon', 'chicken', 'duck', 'rocket', 'exam', 'ghost', 'turtle', 'unicorn', 'alien', 'fish', 'parcel', 'ninja',
  'dino', 'phone', 'bee', 'volcano', 'cash', 'pizza', 'snowman', 'penguin', 'dragon', 'santa', 'kite', 'robot', 'cat', 'frog', 'kangaroo', 'tiger', 'boba', 'icecream', 'octopus', 'bat',
  'bus', 'riceball', 'sock', 'lightning', 'coffee', 'sheep', 'hamster', 'star', 'tornado', 'snail'];
const petLive = x => x.status === '待孵' || x.status === '蛋' || x.status === '寵物';
const petSheet = () => {
  const sh = textSheet(SHEET_PET, HEAD_PET, [1, 2, 3, 6, 7, 9, 10, 12]);
  if (sh.getRange(1, 13).getValue() !== '上限') sh.getRange(1, 13).setValue('上限').setFontWeight('bold').setBackground('#ede7fb');
  if (sh.getRange(1, 14).getValue() !== '孵化結果') sh.getRange(1, 14).setValue('孵化結果').setFontWeight('bold').setBackground('#ede7fb');
  return sh;
};
function petRows() {
  const sh = getSS().getSheetByName(SHEET_PET);
  if (!sh || sh.getLastRow() < 2) return [];
  const ms = v => (v instanceof Date ? v.getTime() : Number(v) || 0);
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_PET.length).getValues().map((r, i) => ({
    row: i + 2, id: String(r[0]), owner: String(r[1]), reason: String(r[2]), born: ms(r[3]), hatch: ms(r[4]), name: String(r[5]), img: String(r[6]),
    hp: Number(r[7]) || 0, decay: String(r[8]), status: String(r[9]) === '死亡' ? '覓食' : String(r[9]), died: ms(r[10]), fed: String(r[11]), cap: Number(r[12]) || 0, gone: String(r[13] || ''),
  })).filter(x => x.id && x.status !== '刪除');
}
/* HP 規則：
 *  ・每一隻蛋／寵物都有自己的「上限」（例如 3 HP、4 HP），餵罐罐最多只能補到自己的上限。
 *  ・同一位主人所有活著的蛋＋寵物，上限加起來最多 10 HP（這是總上限，不是一開始分到的 HP）。
 *  ・第一顆蛋上限 10 HP；之後每多一顆新蛋，上限最大的那隻自動分 1 HP（上限和血量各 1）給新蛋。
 *  ・寵物死掉：牠的上限就沒了，不會分回給其他隻。
 *  ・導師刪除：被刪的那隻的上限和血量，儘量平均分給同一位主人其他的蛋／寵物（除不盡的隨機多給某幾隻）。 */
function petNewEggs(live, k) {
  const pool = live.slice(), eggs = [];
  for (let i = 0; i < k; i++) {
    const egg = { cap: PET.MAX_HP, hp: PET.MAX_HP };
    if (pool.length) {
      const big = pool.slice().sort((a, b) => b.cap - a.cap || a.born - b.born)[0];
      if (big.cap > 1) { big.cap--; if (big.hp > 1) big.hp--; big.hp = Math.min(big.hp, big.cap); big.lent = true; }
      egg.cap = 1; egg.hp = 1;
    }
    egg.born = Date.now() + i;
    pool.push(egg); eggs.push(egg);
  }
  return eggs;
}
/** 生蛋：被加幾分就生幾顆（每位主人的蛋＋活著的寵物最多 10 隻） */
function petLay(owner, reason, when, n) {
  petFix();
  const t = when || Date.now(), live = petRows().filter(x => x.owner === owner && petLive(x));
  const k = Math.max(0, Math.min(Math.round(Number(n) || 1), PET.MAX_HP - live.length));
  if (!k) return 0;
  const sh = petSheet(), at = sh.getLastRow() + 1, eggs = petNewEggs(live, k);
  sh.getRange(at, 1, k, HEAD_PET.length).setValues(eggs.map(e => [Utilities.getUuid().slice(0, 8), owner, String(reason || '').slice(0, 60), new Date(t), '', '', '', e.hp, '', '待孵', '', '', e.cap, '']));
  sh.getRange(at, 4, k, 2).setNumberFormat('yyyy/mm/dd hh:mm');
  if (!when) botMail([[owner, '🥚 你' + (reason ? '因為「' + String(reason).slice(0, 40) + '」' : '') + '被加分，得到 ' + k + ' 顆寵物蛋！\n到「🐾 寵物」按「🐣 孵化」，蛋才會放到講台上開始孵化（一天後揭曉，未使用孵蛋器時約 1/10 會孵出真正的寵物）。\n' + CONFIG.SITE_URL + '#tab=pet']], PET_BOT);
  live.filter(x => x.lent).forEach(x => { sh.getRange(x.row, 8).setValue(x.hp); sh.getRange(x.row, 13).setValue(x.cap); });
  return k;
}
/** 導師移除一顆蛋／一隻寵物（例如多生出來的）：狀態改成「刪除」，牠的上限和血量平均分給同一位主人其他的蛋／寵物 */
function petDelete(who, id) {
  if (!who.teacher) throw new Error('只有導師可以移除');
  withLock(() => {
    petFix();
    const x = petRows().find(r => r.id === String(id));
    if (!x) throw new Error('找不到這顆蛋／這隻寵物');
    const sh = petSheet();
    sh.getRange(x.row, 10).setValue('刪除');
    if (petLive(x)) petGiveAway(x);
    petFix();
  });
  return getPets(who);
}
/** 主人按「孵化」：蛋放到講台上，一天後孵化（導師也可以幫忙按） */
function petIncubate(who, ids) {
  ids = (Array.isArray(ids) ? ids : [ids]).map(String);
  let n = 0;
  withLock(() => {
    const sh = petSheet(), now = Date.now();
    petRows().filter(x => ids.indexOf(x.id) >= 0 && x.status === '待孵' && (who.teacher || x.owner === who.key)).forEach(x => {
      sh.getRange(x.row, 5).setValue(new Date(now + PET.HATCH_H * 3600e3)).setNumberFormat('yyyy/mm/dd hh:mm');
      sh.getRange(x.row, 10).setValue('蛋');
      n++;
    });
  });
  if (!n) throw new Error('沒有可以孵化的蛋');
  return getPets(who);
}
/** 一隻蛋／寵物不見了（導師刪除、孵出奇怪的東西飛走）：牠的上限和血量平均分給同一位主人其他活著的 */
function petGiveAway(x) {
  const sh = petSheet(), rest = petRows().filter(r => r.owner === x.owner && petLive(r) && r.id !== x.id);
  if (!rest.length) return;
  const order = rest.map((_, i) => i).sort(() => Math.random() - 0.5), addCap = petSpread(rest, x.cap, order), addHp = petSpread(rest, x.hp, order);   // 同一個順序：多分到上限的那隻也多分到血量
  rest.forEach((r, i) => {
    const cap = r.cap + addCap[i], hp = Math.min(cap, r.hp + addHp[i]);
    sh.getRange(r.row, 8).setValue(hp); sh.getRange(r.row, 13).setValue(cap);
  });
}
/** 主人重新分配上限（只能互相移動，總數不變；每隻至少 1 HP）：上限移過去多少，血量也跟著移多少 */
function petAllot(who, owner, plan) {
  owner = who.teacher ? String(owner || '') : who.key;
  withLock(() => {
    petTick();
    const list = petRows().filter(x => x.owner === owner && petLive(x));
    if (!list.length) throw new Error('沒有可以分配的寵物');
    const total = list.reduce((s, x) => s + x.cap, 0);
    const next = list.map(x => Math.round(Number((plan || {})[x.id])));
    if (next.some(v => !(v >= 1))) throw new Error('每一隻的上限至少要 1 🍚');
    const sum = next.reduce((s, v) => s + v, 0);
    if (sum !== total) throw new Error('只能互相移動，上限加起來要剛好 ' + total + ' 🍚（現在是 ' + sum + ' 🍚）');
    const sh = petSheet();
    list.forEach((x, i) => {
      const hp = Math.max(1, Math.min(next[i], x.hp + next[i] - x.cap));
      sh.getRange(x.row, 8).setValue(hp); sh.getRange(x.row, 13).setValue(next[i]);
    });
  });
  return getPets(who);
}
/** 孵化、每天扣血、死掉：讀的時候順便更新（不用定時觸發） */
function petTick() {
  const now = Date.now(), today = ymd(new Date()), sh = petSheet();
  const dayN = s => Math.round(Utilities.parseDate(s, CONFIG.TIMEZONE, 'yyyy/MM/dd').getTime() / 864e5);
  const boosts = {};
  spendRows().filter(r => r.use === '使用孵蛋器').forEach(r => { boosts[r.target] = (boosts[r.target] || 0) + 1; });
  petRows().forEach(x => {
    if (x.status === '蛋' && now >= x.hatch) {
      if (Math.random() >= Math.min(1, PET.HATCH_OK * Math.pow(2, boosts[x.id] || 0))) {   // 孵出奇怪的東西，然後離開（鳥飛走、法拉利被拖吊…）
        x.status = '飛走'; x.gone = PET_GONE[Math.floor(Math.random() * PET_GONE.length)];
        sh.getRange(x.row, 10).setValue('飛走'); sh.getRange(x.row, 14).setValue(x.gone);
        petGiveAway(x);
        return;
      }
      x.status = '寵物'; x.hp = Math.max(1, x.hp || 1); x.decay = ymd(new Date(x.hatch));   // 孵化：從孵化那天開始算血量
      sh.getRange(x.row, 8, 1, 3).setValues([[x.hp, x.decay, x.status]]);
    }
    if (x.status !== '寵物' || !x.decay || x.decay >= today) return;
    const days = dayN(today) - dayN(x.decay);
    if (days <= 0) return;
    x.hp -= days;
    if (x.hp <= 0) {   // 掛掉：死亡時間＝血量剛好歸零的那一天（牠的上限不會分回給其他隻）
      const deadDay = dayN(x.decay) + days + x.hp;
      sh.getRange(x.row, 8, 1, 4).setValues([[0, today, '覓食', new Date(deadDay * 864e5 + 8 * 3600e3)]]);
    } else sh.getRange(x.row, 8, 1, 2).setValues([[x.hp, today]]);
  });
  petFix();
}
/** 把 n 平均分給 list（除不盡的隨機給某幾隻多 1）；回傳每隻分到的數量 */
function petSpread(list, n, order) {
  const k = list.length, base = Math.floor(n / k), extra = {};
  order = order || list.map((_, i) => i).sort(() => Math.random() - 0.5);
  for (let j = 0; j < n % k; j++) extra[order[j]] = 1;
  return list.map((x, i) => base + (extra[i] || 0));
}
/** 檢查每位主人：補上舊資料沒有的上限、上限加起來不能超過 10 HP、血量不能超過自己的上限 */
function petFix() {
  const by = {}, sh = petSheet();
  petRows().filter(petLive).forEach(x => (by[x.owner] = by[x.owner] || []).push(x));
  Object.keys(by).forEach(o => {
    const list = by[o], before = list.map(x => x.cap + '/' + x.hp);
    const fresh = list.every(x => !x.cap);   // 舊資料（還沒有上限欄）：上限先等於現在的血量，剩下的平均補到 10
    list.forEach(x => { if (!x.cap) x.cap = Math.max(1, x.hp); });
    if (fresh) {
      const room = PET.MAX_HP - list.reduce((s, x) => s + x.cap, 0);
      if (room > 0) { const add = petSpread(list, room); list.forEach((x, i) => { x.cap += add[i]; }); }
    }
    if (list.reduce((s, x) => s + x.cap, 0) > PET.MAX_HP) {   // 超過 10：上限重新平均分成 10
      const caps = petSpread(list, PET.MAX_HP);
      list.forEach((x, i) => { x.cap = Math.max(1, caps[i]); });
    }
    list.forEach((x, i) => {
      x.hp = Math.max(1, Math.min(x.hp, x.cap));
      if (x.cap + '/' + x.hp !== before[i]) { sh.getRange(x.row, 8).setValue(x.hp); sh.getRange(x.row, 13).setValue(x.cap); }
    });
  });
}
const petPub = x => ({ id: x.id, owner: x.owner, reason: x.reason, born: x.born, hatch: x.hatch, name: x.name, img: x.img ? 1 : 0, imgId: x.img, hp: x.hp, cap: x.cap, status: x.status, died: x.died, fed: x.fed, gone: x.gone });
function getPets(who) {
  withLock(() => {
    // 第一次用：補上最近一次被加分的同學的寵物蛋
    if (!getSS().getSheetByName(SHEET_PET)) {
      petSheet();
      const psh = pointsSheet();
      if (psh.getLastRow() > 1) {
        const last = psh.getRange(2, 1, psh.getLastRow() - 1, 7).getValues().filter(r => Number(r[2]) > 0 && String(r[1]).trim()).pop();
        if (last) petLay(String(last[1]).trim(), String(last[4]), Date.now());
      }
    }
    // 補一次：最近 3 天被加分（包含擂台賽獲勝）但還沒有寵物蛋的同學，每人每天補一顆
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty('PET_BACKFILL_2')) {
      const psh = pointsSheet(), since = Date.now() - 3 * 864e5;
      if (psh.getLastRow() > 1) psh.getRange(2, 1, psh.getLastRow() - 1, 7).getValues().forEach(r => {
        const t = r[6] instanceof Date ? r[6].getTime() : r[0] instanceof Date ? r[0].getTime() : 0;
        if (Number(r[2]) > 0 && String(r[1]).trim() && t >= since) petLay(String(r[1]).trim(), String(r[4]), t);
      });
      props.setProperty('PET_BACKFILL_2', '1');
    }
    petTick();
    if (!who.teacher && who.role !== 'G') claimBoxEggs(who.key);
  });
  const week = Date.now() - 7 * 864e5;   // 死掉超過一週的不顯示
  // 最近一週誰餵了罐罐（次數多的，寵物比較常去他的座位旁邊睡覺）
  const fed = {}, sp = spendRows();
  sp.forEach(r => { if (r.use !== '罐罐' || r.t < week) return; const m = fed[r.target] || (fed[r.target] = {}); m[r.who] = (m[r.who] || 0) + 1; });
  const feeders = id => Object.entries(fed[id] || {}).map(([k, n]) => ({ key: k, n: n })).sort((a, b) => b.n - a.n);
  const rows = petRows();
  const boosts = {};
  sp.filter(r => r.use === '使用孵蛋器').forEach(r => { boosts[r.target] = (boosts[r.target] || 0) + 1; });
  // 🚗 交通工具：每隻寵物的設定＋每位主人擁有的種類
  const rm = rideMap(), rides = {}, owned = {}, meK = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  rows.filter(x => x.status === '寵物').forEach(x => { if (!owned[x.owner]) owned[x.owner] = ridesOf(sp, x.owner); if (rm[x.id] && owned[x.owner].includes(rm[x.id].v)) rides[x.id] = rm[x.id]; });
  if (!owned[meK]) owned[meK] = ridesOf(sp, meK);
  const rim = rideImgMap(), rideImgs = {};
  Object.keys(rim).forEach(k => { if (owned[k.split('|')[0]] && owned[k.split('|')[0]].indexOf(k.split('|')[1]) >= 0) rideImgs[k] = rim[k]; });
  return { incubators: incubatorsOf(who.key), pendingGiftEggs: boxBonusRows().filter(x => x.key === who.key && !x.egg).length, ok: true, rides: rides, owned: owned, rideImgs: rideImgs, ridePrice: RIDE_PRICE, pets: rows.filter(x => petLive(x) || (x.status === '覓食' && x.died > week)).map(x => Object.assign(petPub(x), { feeders: feeders(x.id), boostUses: boosts[x.id] || 0, hatchChance: Math.min(1, PET.HATCH_OK * Math.pow(2, boosts[x.id] || 0)) })),
    gone: rows.filter(x => x.status === '飛走' && x.hatch > week).map(petPub), hatchOk: PET.HATCH_OK, me: who.teacher ? CONFIG.TEACHER_NAME : who.key, now: Date.now(), food: PET.FOOD, max: PET.MAX_HP };
}
/** 神奇罐罐購買後立即使用：上限 +1，保留現有 HP，主人合計上限最多 10。 */
function magicPetCan(who, id) {
  const owner=who.teacher?CONFIG.TEACHER_NAME:who.key, price=5;
  if(who.role==='G')throw new Error('請先登入班級帳號');
  withLock(()=>{
    petTick();
    const live=petRows().filter(x=>x.owner===owner && petLive(x));
    const pet=live.find(x=>x.id===String(id) && x.status==='寵物');
    if(!pet)throw new Error('請選擇自己仍在班上的寵物');
    if(live.reduce((sum,x)=>sum+x.cap,0)>=PET.MAX_HP)throw new Error('你的蛋與寵物上限合計已達 10，無法再使用神奇罐罐');
    if(!who.teacher && coinsOf(owner).coins<price)throw new Error('神奇罐罐需要 5 點，點數不足');
    const cell=petSheet().getRange(pet.row,13);
    cell.setValue(pet.cap+1);
    try { addSpend(owner,who.teacher?0:price,'神奇罐罐',pet.id,'生命值上限 '+pet.cap+' → '+(pet.cap+1)+'，現有生命值不變'); }
    catch(error){cell.setValue(pet.cap);throw error;}
  });
  return getPets(who);
}
/** 餵罐罐：花 1 點，+1 HP（最多補到這隻自己的上限） */
function feedPet(who, id) {
  const me = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  withLock(() => {
    petTick();
    const x = petRows().find(r => r.id === String(id));
    if (!x || x.status !== '寵物') throw new Error('這隻寵物現在不能餵（還是蛋，或已經跑出去覓食了）');
    if (x.hp >= x.cap) throw new Error('牠已經吃飽了（牠的上限是 ' + x.cap + ' 🍚）');
    if (!who.teacher) {
      const c = coinsOf(me);
      if (c.coins < PET.FOOD) throw new Error('點數不夠（罐罐要 ' + PET.FOOD + ' 點，你有 ' + c.coins + ' 點）');
    }
    addSpend(me, who.teacher ? 0 : PET.FOOD, '罐罐', x.id, '餵 ' + (x.name || x.owner + ' 的寵物'));
    petSheet().getRange(x.row, 8).setValue(x.hp + 1);
    petSheet().getRange(x.row, 12).setValue(me + ' ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm'));
  });
  return getPets(who);
}
// ── 🚗 寵物的交通工具：商店買（每種 10 點，永久保存，不會消耗），主人設定哪一隻寵物搭哪一種、要不要顯示、怎麼走 ──
//    擁有：「點數使用」工作表（用途：寵物交通工具、對象：car／ring／rocket／boat）；每隻寵物的設定：Script Properties PET_RIDE
const PET_RIDES = { car: '汽車', ring: '游泳圈', rocket: '火箭', boat: '船', ufo: '飛碟', worm: '巨大毛毛蟲' };
const RIDE_PRICE = 10;
// 每種交通工具只能走自己的路線（只能選方向）
const RIDE_ROUTES = { car: ['cw', 'ccw'], ring: ['cw', 'ccw'], boat: ['h', 'v'], rocket: ['x', 'v'], ufo: ['cw', 'ccw', 'warp'], worm: ['lr', 'rl'] };
function ridesOf(rows,key) {
  const rv=rideRevoked(),owned=new Set();
  rows.filter(x=>x.who===key).forEach(x=>{
    if(x.use==='賣出道具'&&x.target.indexOf('ride:')===0)owned.delete(x.target.slice(5));
    if(x.use==='寵物交通工具'&&x.t>(rv[key+'|'+x.target]||0))owned.add(x.target);
    if(x.use==='轉送交通工具')owned.delete(x.target);
  });return [...owned];
}
const rideMap = () => arenaJson(PropertiesService.getScriptProperties().getProperty('PET_RIDE')) || {};
function buyRide(who, kind) {
  if (!PET_RIDES[kind]) throw new Error('沒有這種交通工具');
  withLock(() => {
    if (ridesOf(spendRows(), who.key).indexOf(kind) >= 0) throw new Error('你已經有' + PET_RIDES[kind] + '了（永久保存，不用再買）');
    if (!who.teacher) {
      const c = coinsOf(who.key);
      if (c.coins < RIDE_PRICE) throw new Error('點數不夠（' + PET_RIDES[kind] + '要 ' + RIDE_PRICE + ' 點，你有 ' + c.coins + ' 點）');
    }
    addSpend(who.key, who.teacher ? 0 : RIDE_PRICE, '寵物交通工具', kind, '買了寵物的' + PET_RIDES[kind]);
  });
  return shopState(who);
}
/** 轉送現有交通工具：扣除持有權並卸下；導師無持有物時可免費贈送。 */
function giftRide(who, kind, to) {
  if (!PET_RIDES[kind]) throw new Error('沒有這種交通工具');
  if (to === who.key || getStudents().students.indexOf(to) < 0) throw new Error('請選擇要送的同學');
  const giver = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  withLock(() => {
    if (ridesOf(spendRows(), to).indexOf(kind) >= 0) throw new Error('對方已經有' + PET_RIDES[kind] + '了，不能重複贈送');
    const transfer=ridesOf(spendRows(),who.key).includes(kind);
    if(!transfer&&!who.teacher)throw new Error('你沒有可轉送的'+PET_RIDES[kind]);
    const sh=getSheet(SHEET_SPEND,HEAD_SPEND),now=new Date(),rows=[];
    if(transfer)rows.push([now,who.key,0,'轉送交通工具',kind,'送給 '+to,Utilities.getUuid().slice(0,8)]);
    rows.push([now,to,0,'寵物交通工具',kind,giver+' 送的',Utilities.getUuid().slice(0,8)]);
    sh.getRange(sh.getLastRow()+1,1,rows.length,HEAD_SPEND.length).setValues(rows);
    if(transfer){const rm=rideMap(),mine=petRows().filter(x=>x.owner===who.key).map(x=>x.id);Object.keys(rm).forEach(id=>{if(mine.includes(id)&&rm[id].v===kind)delete rm[id];});PropertiesService.getScriptProperties().setProperty('PET_RIDE',JSON.stringify(rm));}
  });
  try {
    botMail([[to, '🎁 ' + giver + ' 送你「' + PET_RIDES[kind] + '」！\n到寵物卡的「🚗 交通工具」就能使用，永久保存。\n' + CONFIG.SITE_URL + '#tab=pet']], GIFT_BOT);
  } catch (e) { Logger.log('交通工具已送出，通知失敗：' + e); }
  return shopState(who);
}
// 交通工具的自訂外觀（主人上傳 PNG 去背）：RIDE_IMG { '主人|car': 雲端檔案 id }；導師移除交通工具：RIDE_REVOKED { '主人|car': 移除時間 }（不退點數，之後可以再買）
const rideImgMap = () => arenaJson(PropertiesService.getScriptProperties().getProperty('RIDE_IMG')) || {};
const rideRevoked = () => arenaJson(PropertiesService.getScriptProperties().getProperty('RIDE_REVOKED')) || {};
function rideLook(who, kind, data, owner) {
  owner = who.teacher ? String(owner || '') : who.key;
  if (!PET_RIDES[kind]) throw new Error('沒有這種交通工具');
  if (!who.teacher && ridesOf(spendRows(), owner).indexOf(kind) < 0) throw new Error('你還沒有' + PET_RIDES[kind]);
  let fid = '';
  if (data) {
    const m = String(data).match(/^data:image\/(png|jpeg|webp|gif);base64,(.+)$/);
    if (!m) throw new Error('請選一張圖片（建議 PNG 去背）');
    const bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > 600000) throw new Error('圖片太大了');
    const root = getRootFolder(), it = root.getFoldersByName('班級寵物'), folder = it.hasNext() ? it.next() : root.createFolder('班級寵物');
    fid = folder.createFile(Utilities.newBlob(bytes, 'image/' + m[1], '交通工具_' + owner + '_' + kind + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]))).getId();
  }
  withLock(() => {
    const map = rideImgMap(), k = owner + '|' + kind;
    if (map[k]) { try { DriveApp.getFileById(map[k]).setTrashed(true); } catch (e) { /* 舊檔不在了 */ } }
    if (fid) map[k] = fid; else delete map[k];
    PropertiesService.getScriptProperties().setProperty('RIDE_IMG', JSON.stringify(map));
  });
  return getPets(who);
}
function rideImage(id) {
  const map = rideImgMap();
  if (!Object.keys(map).some(k => map[k] === String(id))) return { ok: true, img: '' };
  try { const b = DriveApp.getFileById(String(id)).getBlob(); return { ok: true, img: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) }; }
  catch (e) { return { ok: true, img: '' }; }
}
/** 導師：移除某位同學的交通工具（連同自訂外觀、正在搭的寵物也下車）；不退點數 */
function rideRemove(who, owner, kind) {
  if (!who.teacher) throw new Error('只有導師可以移除交通工具');
  owner = String(owner || '');
  if (!PET_RIDES[kind]) throw new Error('沒有這種交通工具');
  withLock(() => {
    const props = PropertiesService.getScriptProperties(), k = owner + '|' + kind;
    const rv = rideRevoked(); rv[k] = Date.now(); props.setProperty('RIDE_REVOKED', JSON.stringify(rv));
    const map = rideImgMap();
    if (map[k]) { try { DriveApp.getFileById(map[k]).setTrashed(true); } catch (e) { /* 舊檔不在了 */ } delete map[k]; props.setProperty('RIDE_IMG', JSON.stringify(map)); }
    const rm = rideMap(), mine = petRows().filter(x => x.owner === owner).map(x => x.id);
    Object.keys(rm).forEach(id => { if (mine.indexOf(id) >= 0 && rm[id].v === kind) delete rm[id]; });
    props.setProperty('PET_RIDE', JSON.stringify(rm));
  });
  return getPets(who);
}
function petRide(who, id, r) {
  r = r || {};
  const x = petRows().find(y => y.id === String(id));
  if (!x) throw new Error('找不到這隻寵物');
  if (!who.teacher && x.owner !== who.key) throw new Error('只有寵物的主人可以設定交通工具');
  if (x.status !== '寵物') throw new Error('孵化成寵物以後才能搭交通工具');
  const v = String(r.v || '');
  if (v && !PET_RIDES[v]) throw new Error('沒有這種交通工具');
  if (v && ridesOf(spendRows(), x.owner).indexOf(v) < 0) throw new Error('主人尚未持有' + PET_RIDES[v] + '，請先購買或明確贈送；設定不會贈送交通工具');
  withLock(() => {
    if(v && !ridesOf(spendRows(),x.owner).includes(v))throw new Error('主人已不再持有這個交通工具');
    const m = rideMap();
    if (!v) delete m[x.id];
    else m[x.id] = { v: v, show: r.show !== false, route: RIDE_ROUTES[v].indexOf(String(r.route)) >= 0 ? String(r.route) : RIDE_ROUTES[v][0] };
    PropertiesService.getScriptProperties().setProperty('PET_RIDE', JSON.stringify(m));
  });
  return getPets(who);
}
/** 主人上傳外觀（PNG 去背）、取名字 */
function petLook(who, id, name, data) {
  const x = petRows().find(r => r.id === String(id));
  if (!x) throw new Error('找不到這隻寵物');
  if (!who.teacher && x.owner !== who.key) throw new Error('只有寵物的主人可以改外觀');
  if (x.status === '覓食') throw new Error('牠已經跑出去覓食了');
  let fid = '';
  if (data) {
    const m = String(data).match(/^data:image\/(png|jpeg|webp|gif);base64,(.+)$/);
    if (!m) throw new Error('請選一張圖片（建議 PNG 去背）');
    const bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > 600000) throw new Error('圖片太大了');
    const root = getRootFolder(), it = root.getFoldersByName('班級寵物'), folder = it.hasNext() ? it.next() : root.createFolder('班級寵物');
    fid = folder.createFile(Utilities.newBlob(bytes, 'image/' + m[1], '寵物_' + x.id + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]))).getId();
  }
  withLock(() => {
    const sh = petSheet();
    if (name != null) sh.getRange(x.row, 6).setValue(String(name).trim().slice(0, 12));
    if (fid) sh.getRange(x.row, 7).setValue(fid);
  });
  return getPets(who);
}
function petImage(id) {
  const x = petRows().find(r => r.id === String(id));
  if (!x || !x.img) return { ok: true, img: '' };
  try { const b = DriveApp.getFileById(x.img).getBlob(); return { ok: true, img: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) }; }
  catch (e) { return { ok: true, img: '' }; }
}

// ── 抽籤紀錄：誰抽的、抽到誰、有沒有抽籤卡；全班都看得到最近 30 天 ──
function getDrawLog() {
  const sh = getSS().getSheetByName(SHEET_DRAW);
  if (!sh || sh.getLastRow() < 2) return [];
  const since = Math.max(Date.now() - DRAW_DAYS * 86400e3, Number(PropertiesService.getScriptProperties().getProperty('DRAW_CLEAR_AT') || 0));
  const n = sh.getLastRow() - 1, from = Math.max(0, n - 300);
  return sh.getRange(2 + from, 1, n - from, HEAD_DRAW.length).getValues()
    .filter(r => r[0] instanceof Date && r[0].getTime() > since)
    .map(r => ({ id: String(r[4]), ts: r[0].getTime(), t: Utilities.formatDate(r[0], CONFIG.TIMEZONE, 'MM/dd HH:mm'), by: String(r[1]),
      k: String(r[2]).split('、').filter(Boolean), fx: String(r[3]).split('\n').filter(Boolean) }))
    .reverse();
}
function addDrawLog(who, k, fx) {
  const list = getStudents().students;
  k = (Array.isArray(k) ? k : []).map(String).filter(x => list.indexOf(x) >= 0).slice(0, 10);
  if (!k.length) throw new Error('沒有抽籤結果');
  fx = (Array.isArray(fx) ? fx : []).map(x => String(x).slice(0, 120)).slice(0, 10);
  withLock(() => {
    const sh = getSheet(SHEET_DRAW, HEAD_DRAW);
    sh.getRange(sh.getLastRow() + 1, 1, 1, HEAD_DRAW.length).setValues([[new Date(), who.teacher ? CONFIG.TEACHER_NAME : who.role === 'G' ? '任課老師' : who.key, k.join('、'), fx.join('\n'), Utilities.getUuid().slice(0, 8)]]);
  });
  return getDrawLog();
}

// ── 班費收支：總務（和導師）登記，大家都看得到 ──
const isTreasurer = key => cadreRoles(key).some(r => /^總務/.test(String(r).trim()));
function fundRows() {
  const sh = getSS().getSheetByName(SHEET_FUND);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_FUND.length).getValues()
    .filter(r => !String(r[8]) && String(r[1]).trim())
    .map(r => ({ date: r[0] instanceof Date ? ymd(r[0]) : String(r[0]), item: String(r[1]), type: String(r[2]), amount: Number(r[3]) || 0, note: String(r[4]), by: String(r[5]), id: String(r[7]),
      receipts: String(r[9] || '').split(',').map(x => x.trim()).filter(String) }));
}
function getFund() {
  const rows = fundRows().sort((a, b) => a.date.localeCompare(b.date));
  let bal = 0;
  rows.forEach(r => { bal += r.type === '支出' ? -r.amount : r.amount; r.balance = bal; });
  const inc = rows.filter(r => r.type !== '支出').reduce((t, r) => t + r.amount, 0), out = rows.filter(r => r.type === '支出').reduce((t, r) => t + r.amount, 0);
  return { ok: true, rows: rows.reverse(), income: inc, expense: out, balance: inc - out };
}
function addFund(who, r) {
  if (!who.teacher && !isTreasurer(who.key)) throw new Error('只有總務和導師可以登記班費');
  const item = String(r.item || '').trim().slice(0, 40), note = String(r.note || '').trim().slice(0, 100);
  const amount = Math.round(Number(r.amount) * 100) / 100, type = r.type === '支出' ? '支出' : '收入';
  if (!item) throw new Error('請填品項');
  if (!(amount > 0) || amount > 1e7) throw new Error('金額要大於 0');
  const date = String(r.date || ymd(new Date()));
  const ids = (Array.isArray(r.receipts) ? r.receipts : []).slice(0, 3).map((d, i) => saveReceipt(d, date + '_' + type + '_' + item + '_' + (i + 1)));
  withLock(() => {
    const sh = fundSheet();
    const row = sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, HEAD_FUND.length).setValues([[toDate(date), item, type, amount, note, mailName(who), new Date(), Utilities.getUuid().slice(0, 8), '', ids.join(',')]]);
    sh.getRange(row, 1).setNumberFormat('yyyy/mm/dd');
  });
  return getFund();
}
/** 班費試算表（舊的沒有「收據」欄就補上標題） */
function fundSheet() {
  const sh = getSheet(SHEET_FUND, HEAD_FUND);
  if (String(sh.getRange(1, 10).getValue()) !== '收據') sh.getRange(1, 10).setValue('收據').setFontWeight('bold').setBackground('#ede7fb');
  return sh;
}
/** 收據、證明的照片：放在「班費收據」資料夾（網頁已經先壓縮過） */
function fundFolder() {
  const root = getRootFolder(), it = root.getFoldersByName('班費收據');
  return it.hasNext() ? it.next() : root.createFolder('班費收據');
}
function saveReceipt(data, label) {
  const m = String(data || '').match(/^data:image\/(jpeg|png);base64,(.+)$/);
  if (!m) throw new Error('收據要是照片或圖片');
  const bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 700000) throw new Error('收據照片太大了');
  const name = '班費收據_' + String(label).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) + (m[1] === 'png' ? '.png' : '.jpg');
  return fundFolder().createFile(Utilities.newBlob(bytes, 'image/' + m[1], name)).getId();
}
/** 已經登記的收支，再補上收據 */
function addFundReceipt(who, id, data) {
  if (!who.teacher && !isTreasurer(who.key)) throw new Error('只有總務和導師可以上傳收據');
  const r = fundRows().find(x => x.id === id);
  if (!r) throw new Error('找不到這筆');
  if (r.receipts.length >= RECEIPT_MAX) throw new Error('每一筆最多 ' + RECEIPT_MAX + ' 張收據');
  const fid = saveReceipt(data, r.date + '_' + r.type + '_' + r.item + '_' + (r.receipts.length + 1));
  withLock(() => {
    const sh = fundSheet(), n = sh.getLastRow() - 1;
    const i = sh.getRange(2, 8, n, 1).getValues().findIndex(x => String(x[0]) === id);
    if (i < 0) throw new Error('找不到這筆');
    const cur = String(sh.getRange(i + 2, 10).getValue() || '').split(',').filter(String);
    sh.getRange(i + 2, 10).setValue(cur.concat([fid]).join(','));
  });
  return getFund();
}
/** 看收據：只給「班費收支」裡登記過的檔案（不能拿來讀雲端硬碟的其他檔案） */
function getFundReceipt(fid) {
  fid = String(fid || '');
  if (!fid || !fundRows().some(r => r.receipts.indexOf(fid) >= 0)) throw new Error('找不到這張收據');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, d: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}
function delFund(who, id) {
  if (!who.teacher && !isTreasurer(who.key)) throw new Error('只有總務和導師可以刪除');
  withLock(() => {
    const sh = getSheet(SHEET_FUND, HEAD_FUND);
    const n = sh.getLastRow() - 1;
    const i = n > 0 ? sh.getRange(2, 8, n, 1).getValues().findIndex(x => String(x[0]) === id) : -1;
    if (i < 0) throw new Error('找不到這筆');
    sh.getRange(i + 2, 9).setValue('已刪除 ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm') + '（' + mailName(who) + '）');
  });
  return getFund();
}

// ── 發紅包：幹部發起 → 班長＋副班長＋另外兩位幹部（共 4 人）連署 → 發給全班（商店點數） ──
function packRows() {
  const sh = getSS().getSheetByName(SHEET_PACK);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_PACK.length).getValues().map((r, i) => ({
    row: i + 2, t: r[0] instanceof Date ? r[0].getTime() : 0, time: r[0] instanceof Date ? Utilities.formatDate(r[0], CONFIG.TIMEZONE, 'MM/dd HH:mm') : '',
    by: String(r[1]), reason: String(r[2]), points: Number(r[3]) || 0, signs: String(r[4]).split('、').map(x => x.replace(/（.*$/, '').trim()).filter(Boolean),
    signText: String(r[4]), status: String(r[5]), date: r[6] instanceof Date ? ymd(r[6]) : '', id: String(r[7]),
  }));
}
/** 連署夠不夠：要有班長、副班長，再加另外兩位幹部（共 4 人） */
function packReady(signs) {
  const roles = {};
  signs.forEach(k => { roles[k] = cadreRoles(k).map(r => String(r).trim()); });
  const head = k => roles[k].some(r => r === '班長'), vice = k => roles[k].some(r => r === '副班長');
  const hasHead = signs.some(head), hasVice = signs.some(vice);
  const others = signs.filter(k => !head(k) && !vice(k) && roles[k].length).length;
  return { ok: hasHead && hasVice && others >= 2, hasHead: hasHead, hasVice: hasVice, others: others };
}
function getPacks() {
  const since = Date.now() - 30 * 86400e3;
  return packRows().filter(p => p.status === '連署中' || p.t >= since).reverse()
    .map(p => Object.assign({ need: packReady(p.signs) }, p, { row: undefined }));
}
function packsFor(key) {
  if (key === CONFIG.TEACHER_NAME) return [];
  return packRows().filter(p => p.status === '已發放').map(p => ({ date: p.date, points: p.points, reason: p.reason }));
}
function startPack(who, reason, points) {
  if (who.teacher) throw new Error('紅包活動由幹部發起');
  if (!cadreRoles(who.key).length) throw new Error('只有幹部可以發起紅包活動');
  reason = String(reason || '').trim().slice(0, 60);
  points = Math.round(Number(points));
  if (!reason) throw new Error('請寫發紅包的原因');
  if (!(points >= 1 && points <= PACK_MAX)) throw new Error('每人點數要在 1～' + PACK_MAX + ' 點之間');
  withLock(() => {
    const sh = getSheet(SHEET_PACK, HEAD_PACK);
    const now = new Date();
    sh.getRange(sh.getLastRow() + 1, 1, 1, HEAD_PACK.length).setValues([[now, who.key, reason, points, who.key + '（' + Utilities.formatDate(now, CONFIG.TIMEZONE, 'MM/dd HH:mm') + '）', '連署中', '', Utilities.getUuid().slice(0, 8), '']]);
  });
  return getPacks();
}
function signPack(who, id) {
  if (who.teacher || !cadreRoles(who.key).length) throw new Error('只有幹部可以連署');
  withLock(() => {
    const p = packRows().find(x => x.id === id);
    if (!p || p.status !== '連署中') throw new Error('這個紅包活動已經結束了');
    if (p.signs.indexOf(who.key) >= 0) throw new Error('你已經連署過了');
    const sh = getSheet(SHEET_PACK, HEAD_PACK);
    const signs = p.signs.concat([who.key]);
    sh.getRange(p.row, 5).setValue(p.signText + '、' + who.key + '（' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm') + '）');
    if (packReady(signs).ok) { // 連署夠了：發給全班
      sh.getRange(p.row, 6, 1, 2).setValues([['已發放', new Date()]]);
      sh.getRange(p.row, 9).setValue(getStudents().students.length);
    }
  });
  return getPacks();
}
function cancelPack(who, id) {
  withLock(() => {
    const p = packRows().find(x => x.id === id);
    if (!p || p.status !== '連署中') throw new Error('這個紅包活動已經結束了');
    if (!who.teacher && p.by !== who.key) throw new Error('只有發起人或導師可以取消');
    getSheet(SHEET_PACK, HEAD_PACK).getRange(p.row, 6).setValue('已取消（' + mailName(who) + ' ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm') + '）');
  });
  return getPacks();
}

// ── 飛鴿傳書：寄給同學（或導師）的站內信，3 天後在 App 上消失 ──
const mailName = who => (who.teacher ? CONFIG.TEACHER_NAME : who.key);
function mailRows() {
  const sh = getSS().getSheetByName(SHEET_MAIL);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_MAIL.length).getValues()
    .filter(r => r[0] instanceof Date)
    .map((r, i) => ({ row: i + 2, t: r[0].getTime(), get time() { return Utilities.formatDate(r[0], CONFIG.TIMEZONE, 'MM/dd HH:mm'); }, from: String(r[1]), to: String(r[2]), text: String(r[3]), id: String(r[4]), del: !!r[5] }));
}
/** 收件人刪除一封信：App 上不再顯示（試算表留著紀錄，導師還是看得到） */
function delMail(who, id) {
  const me = mailName(who);
  withLock(() => {
    const m = mailRows().find(x => x.id === String(id) && x.to === me);
    if (!m) throw new Error('找不到這封信');
    const sh = getSheet(SHEET_MAIL, HEAD_MAIL);
    if (sh.getRange(1, 6).getValue() !== '收件人刪除') sh.getRange(1, 6).setValue('收件人刪除');
    sh.getRange(m.row, 6).setValue(Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm'));
  });
  return { ok: true, mails: getMail(who) };
}
function getMail(who) {
  try { weeklyCadreTick(); } catch (e) { Logger.log('幹部每週提醒：' + e); }
  try { lunchTick(); } catch (e) { Logger.log('訂便當定時工作失敗：' + e); }
  try { investTick(); } catch (e) { Logger.log('投資競賽定時工作失敗：' + e); }
  const me = mailName(who), since = Date.now() - MAIL_DAYS * 86400e3;
  return mailRows().filter(m => m.to === me && m.t >= since && !m.del && !(who.teacher && m.from === LEAVE_BOT)).sort((a, b) => b.t - a.t).map(m => ({ t: m.t, time: m.time, from: m.from, to: m.to, text: m.text, id: m.id }));
}
function sendMail(who, to, text) {
  text = String(text || '').trim().slice(0, 200);
  if (!text) throw new Error('請寫下內容');
  const me = mailName(who);
  const ok = to === CONFIG.TEACHER_NAME || getStudents().students.indexOf(to) >= 0;
  if (!ok || to === me) throw new Error('請選擇收件人');
  withLock(() => {
    const today = ymd(new Date());
    if (!who.teacher && mailRows().filter(m => m.from === me && ymd(new Date(m.t)) === today).length >= MAIL_PER_DAY) throw new Error('今天已經寄了 ' + MAIL_PER_DAY + ' 封，明天再寄');
    const sh = getSheet(SHEET_MAIL, HEAD_MAIL);
    sh.getRange(sh.getLastRow() + 1, 1, 1, HEAD_MAIL.length).setValues([[new Date(), me, to, text, Utilities.getUuid().slice(0, 8), '']]);
  });
  return { ok: true };
}
// ── 公布欄：導師、幹部留言；大家打開 App 會先看到 ──
function getBoard(who) {
  const repeated = who ? controlRead('BOARD_REPEAT:' + mailName(who), []) : [];
  const sh = getSS().getSheetByName(SHEET_BOARD);
  if (!sh || sh.getLastRow() < 2) return [];
  const since = Date.now() - BOARD_DAYS * 86400e3;
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_BOARD.length).getValues()
    .filter(r => r[0] instanceof Date && (r[0].getTime() >= since || repeated.includes(String(r[3]))) && !String(r[4]) && (String(r[1]).trim() || String(r[6] || '').trim()))
    .map(r => ({ id: String(r[3]), t: r[0].getTime(), date: ymd(r[0]), time: Utilities.formatDate(r[0], CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm'), text: String(r[1]), by: String(r[2]), image: !!r[6] }))
    .sort((a, b) => b.t - a.t);
}
function boardImageBlob(data) {
  const match=String(data || '').match(/^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if(!match)throw new Error('圖片請使用 JPG、PNG、WebP 或 GIF 格式');
  if(match[2].length>14e6)throw new Error('圖片超過 10 MB，請勾選壓縮或改選較小的圖片');
  const bytes=Utilities.base64Decode(match[2]);
  if(bytes.length>10*1024*1024)throw new Error('圖片超過 10 MB，請勾選壓縮或改選較小的圖片');
  return Utilities.newBlob(bytes,'image/'+match[1],'公告圖片.'+(match[1]==='jpeg'?'jpg':match[1]));
}
function addPost(who, text, image) {
  text = String(text || '').trim().slice(0, 300);
  if (!text && !image) throw new Error('請輸入公告內容或選擇圖片');
  const blob=image ? boardImageBlob(image) : null;
  let file;
  try {
    withLock(() => {
      if(blob){
        const root=getRootFolder(), folders=root.getFoldersByName('公告圖片');
        file=(folders.hasNext()?folders.next():root.createFolder('公告圖片')).createFile(blob);
      }
      const sh = getSheet(SHEET_BOARD, HEAD_BOARD);
      if(sh.getRange(1,7).getValue()!==HEAD_BOARD[6])sh.getRange(1,7).setValue(HEAD_BOARD[6]);
      sh.getRange(sh.getLastRow()+1,1,1,HEAD_BOARD.length).setValues([[new Date(),text,who.teacher?CONFIG.TEACHER_NAME:who.key,Utilities.getUuid().slice(0,8),'','',file?file.getId():'']]);
    });
  } catch(error) {
    if(file)file.setTrashed(true);
    throw error;
  }
  return getBoard(who);
}
function getBoardImage(who,id) {
  if(!getBoard(who).some(p=>p.id===id && p.image))throw new Error('找不到這則公告的圖片');
  const sh=getSS().getSheetByName(SHEET_BOARD);
  const row=sh.getRange(2,1,sh.getLastRow()-1,HEAD_BOARD.length).getValues().find(r=>String(r[3])===id);
  const blob=DriveApp.getFileById(String(row[6])).getBlob();
  return {ok:true,data:'data:'+blob.getContentType()+';base64,'+Utilities.base64Encode(blob.getBytes())};
}
/** 修改：只能改自己的（導師可以改全部）；原本的內容記在「修改紀錄」欄 */
function editPost(who, id, text) {
  text = String(text || '').trim().slice(0, 300);
  withLock(() => {
    const sh = getSheet(SHEET_BOARD, HEAD_BOARD);
    const n = sh.getLastRow() - 1;
    const vals = n > 0 ? sh.getRange(2, 1, n, HEAD_BOARD.length).getValues() : [];
    const i = vals.findIndex(r => String(r[3]) === id);
    if (i < 0 || String(vals[i][4])) throw new Error('找不到這則留言');
    if (!who.teacher && String(vals[i][2]) !== who.key) throw new Error('只能修改自己發布的留言');
    if (!text && !vals[i][6]) throw new Error('請輸入公告內容');
    const log = String(vals[i][5] || '') + (vals[i][5] ? '\n' : '') + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm') + ' 修改前：' + String(vals[i][1]);
    sh.getRange(i + 2, 2).setValue(text);
    sh.getRange(i + 2, 6).setValue(log);
  });
  return getBoard();
}
/** 刪除：只標記「已刪除」，紀錄留在試算表；只能刪自己的（導師可以刪全部） */
function delPost(who, id) {
  withLock(() => {
    const sh = getSheet(SHEET_BOARD, HEAD_BOARD);
    const n = sh.getLastRow() - 1;
    if (n < 1) return;
    const vals = sh.getRange(2, 1, n, HEAD_BOARD.length).getValues();
    const i = vals.findIndex(r => String(r[3]) === id);
    if (i < 0) throw new Error('找不到這則留言');
    if (!who.teacher && String(vals[i][2]) !== who.key) throw new Error('只能刪除自己發布的留言');
    sh.getRange(i + 2, 5).setValue('已刪除 ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm') + '（' + (who.teacher ? CONFIG.TEACHER_NAME : who.key) + '）');
  });
  return getBoard();
}
// 每天 4 位：資料科 2 位、多媒科 2 位（各科最多 2 位）
function dutySheet() {
  const sh = getSheet(SHEET_DUTY, HEAD_DUTY);
  if (String(sh.getRange(1, 4).getValue()) !== HEAD_DUTY[3]) sh.getRange(1, 1, 1, HEAD_DUTY.length).setValues([HEAD_DUTY]).setFontWeight('bold'); // 舊版只有 2 位
  return sh;
}
function getDuty() {
  const sh = getSS().getSheetByName(SHEET_DUTY);
  const today = ymd(new Date());
  if (!sh || sh.getLastRow() < 2 || String(sh.getRange(1, 4).getValue()) !== HEAD_DUTY[3]) return { date: today, list: [] };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i], d = r[0] instanceof Date ? ymd(r[0]) : String(r[0]);
    if (d === today) return { date: today, list: r.slice(1, 5).map(String).filter(Boolean), by: String(r[5]) };
  }
  return { date: today, list: [] };
}
function setDuty(who, list) {
  if (!who.teacher && !cadreRoles(who.key).some(r => /^副?班長$/.test(String(r).trim()))) throw new Error('只有班長、副班長可以登記值日生');
  const all = getStudents().students;
  list = (Array.isArray(list) ? list : []).map(String).filter(Boolean);
  if (!list.length || list.length > 4) throw new Error('請選擇值日生（最多 4 位）');
  if (list.some(k => all.indexOf(k) < 0)) throw new Error('名單裡找不到這位同學');
  if (new Set(list).size !== list.length) throw new Error('同一個人不能選兩次');
  const per = {};
  list.forEach(k => { const d = (k.match(/^\D*/) || [''])[0]; per[d] = (per[d] || 0) + 1; });
  if (Object.keys(per).some(d => per[d] > 2)) throw new Error('每一科最多 2 位值日生');
  withLock(() => {
    const sh = dutySheet();
    const today = ymd(new Date());
    const vals = [[today].concat([0, 1, 2, 3].map(i => list[i] || '')).concat([who.key, new Date()])];
    // 今天已經登記過就改那一列
    const n = sh.getLastRow() - 1;
    const i = n > 0 ? sh.getRange(2, 1, n, 1).getValues().findIndex(r => (r[0] instanceof Date ? ymd(r[0]) : String(r[0])) === today) : -1;
    const row = i >= 0 ? i + 2 : sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, HEAD_DUTY.length).setValues(vals);
    sh.getRange(row, 1).setNumberFormat('yyyy/mm/dd');
  });
  return getDuty();
}
// ── 小太陽卡／小雨傘卡：放在某位同學的座位上方，維持 5 天（到期日記在「說明」欄）──
const WEATHER = { sun: '小太陽卡', rain: '小雨傘卡' };
function buyWeather(who, kind, to) {
  const card = WEATHER[kind];
  if (!card) throw new Error('沒有這種卡片');
  if (getStudents().students.indexOf(to) < 0) throw new Error('請選擇同學');
  withLock(() => {
    addSpend(who.key, payCard(who, card, CONFIG.WEATHER_PRICE), card, to, daysLater(CONFIG.WEATHER_DAYS));
  });
  return shopState(who);
}
/** 還有效的小太陽、小雨傘：[{ kind, to, by, exp }] */
function weatherList() {
  const today = ymd(new Date());
  return spendRows().filter(x => (x.use === WEATHER.sun || x.use === WEATHER.rain) && /^\d{4}\/\d{2}\/\d{2}$/.test(x.note) && x.note >= today)
    .map(x => ({ kind: x.use === WEATHER.sun ? 'sun' : 'rain', to: x.target, by: x.who, exp: x.note }));
}
// ── 抽籤轉移卡／抽籤必中卡：記在「點數使用」；抽籤畫面（導師、幹部）讀取後套用 ──
const isUsedNote = n => /^已使用/.test(String(n));
/** 抽籤加權：{ 同學: { w: 1.3, pts: 3, left: 2 } }；每筆扣分在它之後的 DRAW_BOOST_TIMES 次抽籤內有效 */
function drawWeights() {
  const out = {};
  const psh = pointsSheet();
  if (psh.getLastRow() < 2) return out;
  const since = Date.now() - 60 * 86400e3;
  const dsh = getSS().getSheetByName(SHEET_DRAW);
  const draws = dsh && dsh.getLastRow() > 1 ? dsh.getRange(2, 1, dsh.getLastRow() - 1, 1).getValues().map(r => (r[0] instanceof Date ? r[0].getTime() : 0)).filter(t => t >= since) : [];
  const N = Number(CONFIG.DRAW_BOOST_TIMES) || 3, B = Number(CONFIG.DRAW_BOOST) || 0.1;
  psh.getRange(2, 1, psh.getLastRow() - 1, 7).getValues().forEach(r => {
    const p = Number(r[2]) || 0, who = String(r[1]).trim(), t = timeOf(r[6] || r[0]);
    if (p >= 0 || !who || t < since) return;
    const used = draws.filter(d => d > t).length;
    if (used >= N) return;
    const o = out[who] || (out[who] = { pts: 0, left: 0 });
    o.pts += -p; o.left = Math.max(o.left, N - used);
  });
  Object.keys(out).forEach(k => { out[k].w = Math.round((1 + out[k].pts * B) * 100) / 100; });
  return out;
}
function drawFx() {
  const since = Date.now() - CONFIG.TRANSFER_DAYS * 86400e3;
  const rows = spendRows();
  return {
    weights: drawWeights(), boost: CONFIG.DRAW_BOOST, boostTimes: CONFIG.DRAW_BOOST_TIMES,
    // 同一人買好幾次：用最新的那張
    transfers: rows.filter(x => x.use === '抽籤轉移卡' && x.t >= since && !isUsedNote(x.note)).map(x => ({ id: x.id, from: x.who, to: x.target, until: ymd(new Date(x.t + CONFIG.TRANSFER_DAYS * 86400e3)), t: x.t })),
    sure: rows.filter(x => x.use === '抽籤必中卡' && !isUsedNote(x.note)).map(x => ({ id: x.id, by: x.who, target: x.target, t: x.t })),
  };
}
function myDrawCards(key) {
  const fx = drawFx();
  return { transfer: fx.transfers.filter(x => x.from === key).pop() || null, sure: fx.sure.filter(x => x.by === key) };
}
function buyDrawCard(who, kind, to) {
  const card = kind === 'transfer' ? '抽籤轉移卡' : kind === 'sure' ? '抽籤必中卡' : '';
  if (!card) throw new Error('沒有這種卡片');
  if (getStudents().students.indexOf(to) < 0) throw new Error('請選擇同學');
  if (kind === 'transfer' && who.teacher) throw new Error('導師不會被抽到，不用轉移卡');
  if (kind === 'transfer' && to === who.key) throw new Error('替身不能是自己');
  const price = kind === 'transfer' ? CONFIG.TRANSFER_PRICE : CONFIG.SURE_PRICE;
  withLock(() => {
    addSpend(who.key, payCard(who, card, price), card, to, '');
  });
  return shopState(who);
}
/** 抽籤畫面用掉一張必中卡 */
function drawUsed(id) {
  return withLock(() => {
    const sh = getSheet(SHEET_SPEND, HEAD_SPEND);
    const n = sh.getLastRow() - 1;
    if (n < 1) return { ok: false };
    const ids = sh.getRange(2, 7, n, 1).getValues();
    const i = ids.findIndex(r => String(r[0]) === id);
    if (i < 0 || isUsedNote(sh.getRange(i + 2, 6).getValue())) return { ok: false };
    sh.getRange(i + 2, 6).setValue('已使用 ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MM/dd HH:mm'));
    return { ok: true };
  });
}
/** 成員點數用：每位同學持有（還沒用、還有效）的特殊道具，和用過的次數 */
function itemsByStudent() {
  const today = ymd(new Date());
  const spend = spendRows(), cards = cardRows(), fx = drawFx();
  const held = {}, used = {};
  const add = (m, k, name, n) => { if (!k || !n) return; (m[k] = m[k] || {})[name] = (m[k][name] || 0) + n; };
  // 手上的道具卡（別人送的、段考獎勵）：收到的 − 用掉的
  const got = {};
  cards.forEach(c => { got[c.who] = true; });
  Object.keys(got).forEach(k => { const h = heldCards(k, cards, spend); Object.keys(h).forEach(n => add(held, k, '🎟' + n, h[n])); });
  fx.sure.forEach(x => add(held, x.by, '抽籤必中卡', 1));                          // 還沒發動
  const lastTr = {};
  fx.transfers.forEach(x => { lastTr[x.from] = x; });
  Object.keys(lastTr).forEach(k => add(held, k, '抽籤轉移卡', 1));                // 還在 10 天內
  spend.filter(x => (x.use === '小太陽卡' || x.use === '小雨傘卡') && x.note >= today).forEach(x => add(held, x.who, x.use, 1)); // 放出去還有效
  spend.forEach(x => { if (['煙火', '交換位置卡', '竊盜卡', '小太陽卡', '小雨傘卡', '抽籤轉移卡', '抽籤必中卡'].indexOf(x.use) >= 0) add(used, x.who, x.use, 1); });
  Object.keys(held).forEach(k => Object.keys(held[k]).forEach(n => { if (held[k][n] <= 0) delete held[k][n]; }));
  return { held: held, used: used };
}
// ── 免費道具卡：段考各科名次獎勵交換位置卡 ──
function cardRows() {
  const sh = getSS().getSheetByName(SHEET_CARDS);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_CARDS.length).getValues().map(r => ({
    time: r[0] instanceof Date ? ymd(r[0]) : String(r[0]), who: String(r[1]).trim(), card: String(r[2]), n: Number(r[3]) || 0, from: String(r[4]),
  }));
}
/** 還沒用掉的免費交換位置卡張數＝發放的 − 用掉的（點數 0 的交換位置卡） */
function freeSwapCards(key) {
  return heldCards(key)['交換位置卡'] || 0;
}
const GIFT_CARDS = () => ({ 交換位置卡: CONFIG.SWAP_PRICE, 竊盜卡: CONFIG.STEAL_PRICE, 抽籤必中卡: CONFIG.SURE_PRICE, 煙火: CONFIG.FIREWORK_PRICE, 抽籤轉移卡: CONFIG.TRANSFER_PRICE, 孵蛋器: 5, 小太陽卡: CONFIG.WEATHER_PRICE, 小雨傘卡: CONFIG.WEATHER_PRICE });
/** 手上還沒用的道具卡（別人送的、段考獎勵）：收到的 − 用掉的（點數 0 的使用紀錄） */
function heldCards(key, cards, spend) {
  const out = {};
  (cards || cardRows()).filter(x => x.who === key).forEach(x => { out[x.card] = (out[x.card] || 0) + x.n; });
  (spend || spendRows()).filter(x => x.who === key && x.points === 0 && out[x.use]).forEach(x => { out[x.use]--; });
  (spend || spendRows()).filter(x=>x.who===key&&x.use==='賣出道具'&&x.target.indexOf('card:')===0).forEach(x=>{const k=x.target.slice(5);out[k]=(out[k]||0)-1;});
  Object.keys(out).forEach(k => { if (out[k] <= 0) delete out[k]; });
  return out;
}
/** 用道具：手上有卡就用卡（0 點），沒有就付點數 */
function payCard(who, card, price) {
  if ((heldCards(who.key)[card] || 0) > 0) return 0;
  const c = coinsOf(who.key);
  if (c.coins < price) throw new Error('點數不夠（' + card + '要 ' + price + ' 點，你有 ' + c.coins + ' 點）');
  return price;
}
/** 轉送本人持有的特殊道具：不扣點數；導師無庫存時仍可免費贈送。 */
function giftCard(who, card, to) {
  const price = GIFT_CARDS()[card];
  if (price == null) throw new Error('這個道具不能送人');
  if (getStudents().students.indexOf(to) < 0 || to === who.key) throw new Error('請選擇要送的同學');
  const giver = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  withLock(() => {
    const held=card==='孵蛋器'?incubatorsOf(who.key):(heldCards(who.key)[card]||0),transfer=held>0;
    if(!transfer&&!who.teacher)throw new Error('你沒有可轉送的'+card+'；只能轉送自己持有的道具，不會另外扣點購買。');
    if(card==='孵蛋器'){
      if(transfer)addSpend(who.key,0,'轉出孵蛋器',to,'轉送持有道具');
      addSpend(to,0,'轉入孵蛋器',giver,'收到轉送');
    }else{
      const sh=getSheet(SHEET_CARDS,HEAD_CARDS),now=new Date(),rows=[];
      if(transfer)rows.push([now,who.key,card,-1,'轉送給 '+to]);
      rows.push([now,to,card,1,giver+' 送的']);
      sh.getRange(sh.getLastRow()+1,1,rows.length,HEAD_CARDS.length).setValues(rows);
    }
    addSpend(who.key,0,'轉送道具',to,card);
  });
  botMail([[to, '🎁 ' + giver + ' 送你一張「' + card + '」！\n到「🛍 商店 → 特殊道具」就可以免費使用（會顯示「🎟 你有 1 張」）。\n' + CONFIG.SITE_URL + '#tab=shop']], GIFT_BOT);
  return shopState(who);
}
/** 公布段考後依科內名次發卡；以學期與段考次序鎖定，改名次、重傳或重按均不重發。 */
function grantRankCards(force) {
  if (!force) return; // 開商店不發獎；僅公布段考排名時處理
  withLock(() => {
    const R=examRanks();
    if(!R || !R.cuts[R.latest])return;
    const date=Utilities.formatDate(new Date(R.cuts[R.latest]),CONFIG.TIMEZONE,'yyyy/MM/dd').split('/').map(Number);
    const year=date[1]>=8?date[0]:date[1]>=2?date[0]:date[0]-1, month=date[1]>=8||date[1]===1?8:2;
    const term=year+'-'+month, marker='段考獎勵・'+term+'・'+R.label;
    const props=PropertiesService.getScriptProperties(), flag='RANK_AWARD_'+term+'_'+R.latest;
    const ranks=R.per[R.latest].deptRank, students=new Set(getStudents().students);
    if(!['多','料'].every(d=>R.list.some(p=>p.dept===d&&ranks[p.key]>=1)))return;
    // 孵蛋器獎勵與交換位置卡分開記錄，舊版已發卡也不會漏掉新增的孵蛋器獎勵。
    const hatchFlag='EXAM_INCUBATOR_'+term+'_'+R.latest, hatchNote=marker+'・班名次前十名孵蛋器';
    if(!props.getProperty(hatchFlag)){
      const winners=R.list.filter(p=>students.has(p.key)&&R.per[R.latest].rank?.[p.key]>=1&&R.per[R.latest].rank[p.key]<=10);
      if(winners.length){
        const spend=getSheet(SHEET_SPEND,HEAD_SPEND), n=spend.getLastRow()-1;
        const exists=n>0&&spend.getRange(2,6,n,1).getValues().some(r=>String(r[0])===hatchNote);
        if(!exists){
          const now=new Date(), rows=[];
          winners.forEach(p=>{for(let i=0;i<5;i++)rows.push([now,p.key,0,'轉入孵蛋器','段考獎勵',hatchNote,Utilities.getUuid().slice(0,8)]);});
          spend.getRange(spend.getLastRow()+1,1,rows.length,HEAD_SPEND.length).setValues(rows);
        }
        props.setProperty(hatchFlag,'done');
      }
    }
    if(props.getProperty(flag))return;
    // 承接舊版已發出的獎勵，升級不會替同一次段考再次發卡，也不追回舊卡。
    const termStart=year+'/'+String(month).padStart(2,'0')+'/01', termEnd=month===8?(year+1)+'/02/01':year+'/08/01';
    const awarded=cardRows().some(x=>x.card==='交換位置卡'&&x.n>0&&(x.from.indexOf(marker)===0||
      (x.from.indexOf('扣分統計・'+R.label+' 第')===0&&x.time>=termStart&&x.time<termEnd)));
    if(awarded){props.setProperty(flag,'legacy');return;}
    const top=R.list.filter(p=>students.has(p.key)&&ranks[p.key]>=1&&ranks[p.key]<=CONFIG.RANK_CARD_LIMITS[p.dept]);
    if(!top.length)return;
    const sh = getSheet(SHEET_CARDS, HEAD_CARDS);
    const now = new Date();
    const rows = top.map(p => [now,p.key,'交換位置卡',1,marker+'・'+(p.dept==='多'?'多媒科':'資料科')+' 第 '+ranks[p.key]+' 名']);
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEAD_CARDS.length).setValues(rows);
    props.setProperty(flag,String(now.getTime()));
  });
}
/** 最近幾天的煙火（每支手機自己記得哪些已經看過） */
function fireworksList() {
  const since = Date.now() - CONFIG.FIREWORK_DAYS * 86400e3;
  const list = spendRows().filter(x => x.use === '煙火' && x.t >= since).map(x => ({ id: x.id, by: x.who, to: x.target, time: x.time }));
  try { return list.concat(investFireworks()); } catch (e) { return list; }
}
function saveDeco(who, layers) {
  const today = ymd(new Date());
  const mine = {};
  invRows().forEach(x => { if (x.owner === who.key && x.exp >= today) mine[x.id] = x; });
  const num = (v, lo, hi, d) => { const n = Number(v); return isNaN(n) ? d : Math.max(lo, Math.min(hi, n)); };
  const clean = layers.filter(l => mine[l.inv]).slice(0, 8).map(l => ({
    inv: String(l.inv), x: num(l.x, -0.5, 1.5, 0.5), y: num(l.y, -0.5, 1.5, 0.5), s: num(l.s, 0.05, 2, 0.5), r: num(l.r, -180, 180, 0),
  }));
  withLock(() => {
    const sh = getSheet(SHEET_DECO, HEAD_DECO);
    const cur = decoRows()[who.key];
    const vals = [[who.key, JSON.stringify(clean), new Date()]];
    if (cur) sh.getRange(cur.row, 1, 1, 3).setValues(vals);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, 3).setValues(vals);
  });
  return shopState(who);
}

// ── 座位表 ──
function getSeats() {
  const sh = getSS().getSheetByName(SHEET_SEATS);
  const seats = {};
  const ignored = ignoredStudents();
  if (!sh || sh.getLastRow() < 2) return seats;
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getDisplayValues().forEach(r => {
    const id = String(r[0]).trim(), k = String(r[3]).trim();
    if (id && k && !ignored.has(k)) seats[id] = k;
  });
  return seats;
}
function saveSeats(seats) {
  return withLock(() => writeSeats(seats));
}
function writeSeats(seats) {
  {
    const sh = getSheet(SHEET_SEATS, HEAD_SEATS);
    const ignored = ignoredStudents();
    if (ignored.size && sh.getLastRow() > 1) {
      seats = {...seats};
      sh.getRange(2,1,sh.getLastRow()-1,4).getDisplayValues().forEach(row => {
        const key = String(row[3]).trim();
        if (ignored.has(key) && !seats[row[0]] && !Object.values(seats).includes(key)) seats[row[0]] = key;
      });
    }
    const ids = Object.keys(seats).filter(id => /^\d+-\d+$/.test(id) && seats[id]);
    ids.sort((a, b) => { const x = a.split('-').map(Number), y = b.split('-').map(Number); return x[0] - y[0] || x[1] - y[1]; });
    const rows = ids.map(id => { const p = id.split('-'); return [id, '第' + p[0] + '排', '第' + p[1] + '個', String(seats[id])]; });
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_SEATS.length).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, HEAD_SEATS.length).setNumberFormat('@').setValues(rows);
    return getSeats();
  }
}

// ── 預設座位：座位 → 座號（例如 5-6 → 多02）；沒有存過就用網站內建的預設 ──
function getDefaultSeats() {
  const sh = getSS().getSheetByName(SHEET_DEFSEAT);
  const out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(r => {
    const id = String(r[0]).trim(), c = String(r[1]).trim();
    if (/^\d+-\d+$/.test(id) && c) out[id] = c;
  });
  return out;
}
function saveDefaultSeats(seats) {
  return withLock(() => {
    const sh = getSheet(SHEET_DEFSEAT, HEAD_DEFSEAT);
    const ids = Object.keys(seats).filter(id => /^\d+-\d+$/.test(id) && seats[id]);
    ids.sort((a, b) => { const x = a.split('-').map(Number), y = b.split('-').map(Number); return x[0] - y[0] || x[1] - y[1]; });
    const rows = ids.map(id => [id, faceCode(seats[id]) || String(seats[id])]);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_DEFSEAT.length).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, HEAD_DEFSEAT.length).setNumberFormat('@').setValues(rows);
    return getDefaultSeats();
  });
}

// ── 大頭照：檔名開頭是組別＋座號（料05.jpg、料 24 王小明.jpg、多11陳小華.png 都可以）──
function faceCode(name) {
  const m = String(name).normalize('NFKC').match(/^\s*(\D*?)\s*0*(\d+)/);
  return m ? m[1].trim() + ('0' + m[2]).slice(-2) : '';
}
/** 老師在網頁貼上的大頭照資料夾：只讀取，不會改動裡面的檔案 */
function linkedFaceFolder() {
  const id = PropertiesService.getScriptProperties().getProperty('FACE_LINK_ID') || CONFIG.FACE_FOLDER_ID;
  if (!id) return null;
  try { return DriveApp.getFolderById(id); } catch (e) { return null; }
}
function setFaceFolder(url) {
  const s = String(url || '').trim();
  const m = s.match(/folders\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/) || s.match(/^([\w-]{20,})$/);
  if (!m) throw new Error('看不懂這個連結，請貼上雲端硬碟「資料夾」的連結');
  let folder;
  try { folder = DriveApp.getFolderById(m[1]); } catch (e) { throw new Error('打不開這個資料夾，請確認你的 Google 帳號可以存取'); }
  let count = 0;
  const it = folder.getFiles();
  const byName = faceNameMap();
  while (it.hasNext()) { const f = it.next(); if (/^image\//.test(f.getMimeType()) && fileCode(f.getName(), byName)) count++; }
  PropertiesService.getScriptProperties().setProperty('FACE_LINK_ID', m[1]);
  return { ok: true, name: folder.getName(), count: count };
}
/** 姓名 → 座號（大頭照檔名只寫姓名時用） */
function faceNameMap() {
  const out = {};
  try { getStudents().students.forEach(k => { const m = k.match(/^(\D*?)(\d+)(.*)$/); if (m) out[m[3]] = m[1] + m[2]; }); } catch (e) { /* 沒有名單 */ }
  [CONFIG.TEACHER_PHOTO, CONFIG.TEACHER_NAME].forEach(n => { if (n) out[String(n).replace(/\s+/g, '')] = 'T00'; });
  return out;
}
/** 檔名 → 座號：「料05.jpg」「料 24 王小明.jpg」「王小明.png」都可以 */
function fileCode(fileName, byName) {
  const base = String(fileName).normalize('NFKC').replace(/\.[^.]+$/, '').trim();
  return faceCode(base) || byName[base.replace(/\s+/g, '')] || '';
}
function getFaces(have, portraitsOnly = false) {
  const latest = {}, byName = faceNameMap(), unmatched = [];
  // 連結的資料夾＋網頁上傳的「大頭照」資料夾；同一位同學有好幾張時用最新的
  const folders = [linkedFaceFolder(), getFaceFolder()].filter(Boolean);
  folders.filter((f, i) => folders.findIndex(g => g.getId() === f.getId()) === i).forEach(folder => { // 同一個資料夾只讀一次
    const it = folder.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (!/^image\//.test(f.getMimeType())) continue;
      const code = fileCode(f.getName(), byName);
      if (!code) { unmatched.push(f); continue; }
      if (!latest[code] || f.getLastUpdated() > latest[code].getLastUpdated()) latest[code] = f;
    }
  });
  // 導師的大頭照：沒有設定 TEACHER_PHOTO（或檔名對不上）時，資料夾裡唯一一張對不到同學的照片就當成導師的
  if (!latest.T00 && unmatched.length === 1) latest.T00 = unmatched[0];
  const faces = {};
  Object.keys(latest).forEach(code => {
    const f = latest[code], t = f.getLastUpdated().getTime();
    if (have[code] === t) return;
    let blob = f.getSize() > 80000 ? f.getThumbnail() : null; // 大張的照片用縮圖
    if (!blob) blob = f.getBlob();
    if (blob.getBytes().length > 1500000) return;
    faces[code] = { t: t, d: 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
  });
  if(portraitsOnly)return {ok:true,faces:faces,codes:Object.keys(latest)};
  const decoT = {};
  return { ok: true, faces: faces, codes: Object.keys(latest), deco: decoMap(decoT), decoT: decoT, fireworks: fireworksList(), weather: weatherList() };
}
/** 放大看的時候用的高畫質大頭照：「大頭照_高畫質」資料夾（和「大頭照」同一層、檔名一樣）；沒有就回傳空的 */
function getFaceHD(code) {
  const root = getRootFolder(), it = root.getFoldersByName('大頭照_高畫質');
  if (!code || !it.hasNext()) return { ok: true, d: '' };
  const byName = faceNameMap(), files = it.next().getFiles(), unmatched = [];
  let hit = null;
  while (files.hasNext()) {
    const f = files.next();
    if (!/^image\//.test(f.getMimeType())) continue;
    const c = fileCode(f.getName(), byName);
    if (c === code) { hit = f; break; }
    if (!c) unmatched.push(f);
  }
  if (!hit && code === 'T00' && unmatched.length === 1) hit = unmatched[0]; // 導師的照片（沒設定檔名時）
  if (!hit || hit.getSize() > 1500000) return { ok: true, d: '' };
  const b = hit.getBlob();
  return { ok: true, d: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}
function uploadFace(code, data) {
  code = String(code || '');
  if (!/^\D*\d{2}$/.test(code) || !data) throw new Error('大頭照資料不完整');
  const folder = getFaceFolder();
  const it = folder.getFiles();
  while (it.hasNext()) { const f = it.next(); if (faceCode(f.getName()) === code) f.setTrashed(true); }
  const f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data), 'image/jpeg', code + '.jpg'));
  return { ok: true, t: f.getLastUpdated().getTime() };
}

// ── 線上選位：狀態存在 Script Properties（分段）＋快取，輪詢時不碰試算表 ──
function selRead() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('SEL_ONLINE');
  if (c) return JSON.parse(c);
  const props = PropertiesService.getScriptProperties();
  const n = Number(props.getProperty('SEL_ONLINE_N') || 0);
  let s = '';
  for (let i = 0; i < n; i++) s += props.getProperty('SEL_ONLINE_' + i) || '';
  const S = s ? JSON.parse(s) : { v: 0, status: 'idle' };
  cache.put('SEL_ONLINE', JSON.stringify(S), 21600);
  return S;
}
function selWrite(S) {
  S.v = (S.v || 0) + 1;
  const s = JSON.stringify(S);
  const props = PropertiesService.getScriptProperties();
  const old = Number(props.getProperty('SEL_ONLINE_N') || 0);
  const parts = {};
  let n = 0;
  for (let i = 0; i < s.length; i += 2500) parts['SEL_ONLINE_' + n++] = s.slice(i, i + 2500); // 每段不超過 9KB
  parts.SEL_ONLINE_N = String(n);
  props.setProperties(parts);
  for (let i = n; i < old; i++) props.deleteProperty('SEL_ONLINE_' + i);
  CacheService.getScriptCache().put('SEL_ONLINE', s, 21600);
  return S;
}
const needsTick = S => S.status === 'open' && S.deadline && Date.now() >= S.deadline;
function selMutate(fn) {
  return withLock(() => {
    const S = selRead(), now = Date.now();
    fn(S, now);
    SelEngine.tick(S, now);
    return selWrite(S);
  });
}
function selFresh() {
  const S = selRead();
  return needsTick(S) ? selMutate(() => {}) : S;
}

function selState(v) {
  const S = selFresh();
  if (v && S.v === v) return { ok: true, same: true, now: Date.now() };
  return { ok: true, sel: S, now: Date.now() };
}
function selTeacher(fn) {
  const S = selMutate((S, now) => { if (!S.status || S.status === 'idle') throw new Error('目前沒有進行選位'); fn(S, now); });
  return { ok: true, sel: S, now: Date.now() };
}
function selLoad(who, req) {
  const seats = [...new Set((req.seats || []).map(String).filter(x => /^\d+-\d+$/.test(x)))];
  if (!seats.length) throw new Error('沒有座位資料');
  const ranking = rankOrder(who, req.exam);
  if (!ranking.order.length || seats.length < ranking.order.length) throw new Error('可選座位不足，請先確認座位數量與學生名單');
  const ranks = Object.fromEntries(ranking.order.filter(k => ranking.detail[k]).map(k => [k, ranking.detail[k].rank]));
  const S = withLock(() => {
    const old = selRead(), now = Date.now();
    if (['ready', 'open', 'paused'].includes(old.status)) throw new Error('已有一輪線上選位');
    const next = SelEngine.create({
      v: old.v, now, seats, source: ranking.label, perTurn: 0, maxWishes: 0,
      order: ranking.order, ranks, noRank: ranking.noRank,
    });
    SelEngine.command(next, 'open', now);
    return selWrite(next);
  });
  return { ok: true, sel: S, now: Date.now() };
}
function selCmd(cmd) {
  if (cmd === 'reset') {
    const S = withLock(() => { const old = selRead(); return selWrite({ v: old.v, status: 'idle', blocked: old.blocked || [] }); });
    return { ok: true, sel: S, now: Date.now() };
  }
  if (cmd === 'apply') {
    let seats = {};
    const S = selMutate(S => {
      if (S.status !== 'done' || S.order.some(k => !S.picks[k])) throw new Error('所有同學選完後才能套用');
      if (S.applied) { seats = getSeats(); return; }
      Object.keys(S.picks).forEach(k => { seats[S.picks[k]] = k; });
      seats = writeSeats(seats);
      S.applied = true;
      const log = getSheet(SHEET_SELLOG, HEAD_SELLOG);
      const now = new Date();
      const rows = S.order.filter(k => S.picks[k]).map((k, i) => [now, i + 1, S.ranks[k] || '', k, S.picks[k], ({ wish: '志願', self: '自選', teacher: '老師指定', auto: '系統分配' })[S.how[k]] || '', S.source]);
      if (rows.length) log.getRange(log.getLastRow() + 1, 1, rows.length, HEAD_SELLOG.length).setValues(rows);
    });
    return { ok: true, sel: S, seats: seats, now: Date.now() };
  }
  if (!['pause', 'resume', 'end'].includes(cmd)) throw new Error('不支援這個選位操作');
  return selTeacher((S, now) => SelEngine.command(S, cmd, now));
}
function stuState(key, v) {
  const S = selFresh();
  if (v && S.v === v) return { ok: true, same: true, now: Date.now() };
  return { ok: true, sel: SelEngine.view(S, key, Date.now()), now: Date.now() };
}
function stuMutate(key, fn) {
  const S = selMutate((S, now) => { if (!S.status || S.status === 'idle') throw new Error('目前沒有進行選位'); fn(S, now); });
  return { ok: true, sel: SelEngine.view(S, key, Date.now()), now: Date.now() };
}

// ── 檢查紀錄：只保留「不好」和「未出席」（狀態欄寫「不好」「好、未出席」…）；改成其他狀態時會自動刪掉那一列 ──
function saveRecords(rows) {
  return withLock(() => {
    const sh = getRecordsSheet();
    const last = sh.getLastRow();
    const keys = last > 1 ? sh.getRange(2, COL_KEY, last - 1, 1).getValues().map(r => String(r[0])) : [];
    const index = new Map(keys.map((k, i) => [k, i + 2]));
    const updates = [], deletes = [], appends = new Map();
    if (!sh.getRange(1, 8).getValue()) sh.getRange(1, 8).setValue('狀態').setFontWeight('bold').setBackground('#ede7fb');   // 舊的工作表補上欄位名稱
    rows.forEach(r => {
      const row = index.get(r.key);
      const st = String(r.status || '');
      if (st.indexOf('不好') < 0 && st.indexOf('未出席') < 0) {
        if (row) deletes.push(row);
        appends.delete(r.key);
        return;
      }
      const note = (r.issue ? '【有狀況】' : '') + (r.note || '');
      const vals = [toDate(r.date), r.item, r.owner, note, '', r.inspector || '', r.key, st];
      if (row) updates.push({ row: row, vals: vals, photos: r.photos });
      else appends.set(r.key, { vals: vals, photos: r.photos });
    });
    updates.forEach(u => {
      sh.getRange(u.row, 1, 1, u.vals.length).setValues([u.vals]);
      sh.getRange(u.row, COL_PHOTO).setRichTextValue(photoLinks(u.photos));
    });
    if (deletes.length) {
      if (sh.getMaxRows() - deletes.length < 2) sh.insertRowsAfter(sh.getMaxRows(), deletes.length);
      deletes.sort((a, b) => b - a).forEach(r => sh.deleteRow(r));
    }
    if (appends.size) {
      const list = Array.from(appends.values());
      const start = sh.getLastRow() + 1;
      sh.getRange(start, 1, list.length, HEAD_RECORDS.length).setValues(list.map(x => x.vals));
      list.forEach((x, i) => sh.getRange(start + i, COL_PHOTO).setRichTextValue(photoLinks(x.photos)));
      sh.getRange(start, 1, list.length, 1).setNumberFormat('yyyy/mm/dd');
    }
    return { ok: true, saved: rows.length };
  });
}

// ── 👋 掃區打卡：負責的同學點自己的區域 → 勾「掃區乾淨」→ 簽到；大家在地圖上看到招手圖示（僅供參考，以檢查結果為準）──
const SHEET_CHECKIN = '掃區打卡';
const HEAD_CHECKIN = ['日期', '單位', '地方', '同學', '時間', '乾淨'];
const CHECK_BOT = '🧹 掃地檢查';
const checkinSheet = () => textSheet(SHEET_CHECKIN, HEAD_CHECKIN, [1, 2, 3, 4, 5]);
function getCheckins(date) {
  const d = String(date || ymd(new Date())), sh = getSS().getSheetByName(SHEET_CHECKIN);
  if (!sh || sh.getLastRow() < 2) return { ok: true, rows: [], appeals: appealsOf(d) };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_CHECKIN.length).getValues()
    .filter(r => String(r[0]) === d)
    .map(r => ({ unit: String(r[1]), place: String(r[2]), key: String(r[3]), time: String(r[4]), clean: r[5] === true || String(r[5]) === 'TRUE' }));
  return { ok: true, rows: rows, appeals: appealsOf(d) };
}
function checkin(who, unit, place, clean) {
  if (who.teacher) throw new Error('導師不用打卡');
  unit = String(unit || '').slice(0, 60); place = String(place || '').slice(0, 60);
  if (!unit) throw new Error('請選擇打掃的區域');
  if (!clean) throw new Error('請先勾選「掃區乾淨」');
  const d = ymd(new Date()), t = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'HH:mm');
  withLock(() => {
    const sh = checkinSheet(), n = sh.getLastRow() - 1;
    const vals = n > 0 ? sh.getRange(2, 1, n, 4).getValues() : [];
    const i = vals.findIndex(r => String(r[0]) === d && String(r[1]) === unit && String(r[3]) === who.key);
    if (i >= 0) sh.getRange(i + 2, 5, 1, 2).setValues([[t, true]]);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, HEAD_CHECKIN.length).setValues([[d, unit, place, who.key, t, true]]);
  });
  return getCheckins(d);
}
// ── 💬 掃區意見：負責的同學對檢查結果有意見可以留言；檢查的人、導師可以回覆（像對話一樣）──
const SHEET_APPEAL = '掃區意見';
const HEAD_APPEAL = ['日期', '單位', '地方', '留言的人', '身分', '內容', '時間'];
const appealSheet = () => textSheet(SHEET_APPEAL, HEAD_APPEAL, [1, 2, 3, 4, 5, 6, 7]);
function appealsOf(d) {
  const sh = getSS().getSheetByName(SHEET_APPEAL);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_APPEAL.length).getValues().filter(r => String(r[0]) === d)
    .map(r => ({ unit: String(r[1]), place: String(r[2]), key: String(r[3]), role: String(r[4]), text: String(r[5]), time: String(r[6]) }));
}
function postAppeal(who, unit, place, text, to) {
  unit = String(unit || '').slice(0, 60); place = String(place || '').slice(0, 60); text = String(text || '').trim().slice(0, 300);
  if (!unit || !text) throw new Error('請寫下你的意見');
  const me = who.teacher ? CONFIG.TEACHER_NAME : who.key;
  const role = who.teacher ? '導師' : isInspector(who.key) ? '檢查' : '負責';
  const d = ymd(new Date()), t = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'HH:mm');
  withLock(() => { appealSheet().appendRow([d, unit, place, me, role, text, t]); });
  const students = getStudents().students, ok = students.concat([CONFIG.TEACHER_NAME]);
  // 收件人可以是完整的名字，或只是座號（例如「料26」）
  const resolve = k => (ok.indexOf(k) >= 0 ? k : k === '導師' ? CONFIG.TEACHER_NAME : students.find(s => faceCode(s) === faceCode(k)) || '');
  const list = (to || []).map(k => resolve(String(k))).filter((k, i, a) => k && k !== me && a.indexOf(k) === i).slice(0, 10);
  botMail(list.map(k => [k, '💬 ' + (who.teacher ? '導師' : me) + ' 對「' + place + '」的掃地檢查' + (role === '負責' ? '有意見' : '回覆了') + '：\n' + text + '\n' + CONFIG.SITE_URL + '#tab=clean']), CHECK_BOT);
  return getCheckins(d);
}

/** 檢查的人送出報表：不好（掃區不乾淨）、未出席的同學各收到一封飛鴿傳書 */
function notifyCheck(who, list) {
  const students = getStudents().students;
  const mails = (list || []).slice(0, 80).filter(x => x && students.indexOf(String(x.to)) >= 0 && x.text)
    .map(x => [String(x.to), String(x.text).slice(0, 1500) + '\n' + CONFIG.SITE_URL + '#tab=clean']);
  botMail(mails, CHECK_BOT);
  return { ok: true, sent: mails.length };
}

// ── 掃地檢查即時狀態：導師和檢查幹部互相看得到檢查結果（每天每個檢查單位一列，存整筆紀錄）──
const SHEET_LIVE = '檢查即時狀態';
const HEAD_LIVE = ['日期', '單位', '紀錄', '更新時間', '檢查人'];
const liveSheet = () => textSheet(SHEET_LIVE, HEAD_LIVE, [1, 2, 3, 5]);
function getCheckLive(date) {
  try { cleanBonusTick(); } catch (e) { Logger.log('掃地加分結算失敗：' + e); }
  const d = String(date || ''), sh = liveSheet(), n = sh.getLastRow() - 1;
  if (n < 1) return { ok: true, rows: [] };
  const rows = [];
  sh.getRange(2, 1, n, 3).getValues().forEach(r => {
    if (String(r[0]) !== d) return;
    try { rows.push({ unit: String(r[1]), rec: JSON.parse(r[2]) }); } catch (e) { /* 壞掉的列就跳過 */ }
  });
  return { ok: true, rows: rows };
}
/** 近兩週每位同學每天的打掃結果（好／有瑕疵／不好、未出席），給檢查視窗的燈號用；同學只能看自己的 */
// 全班近兩週（不含今天，今天的手機上就有）一次算好，快取 30 分鐘；有人改了以前的紀錄就清掉
function checkHistAll() {
  const today = ymd(new Date()), ck = 'chkhist:' + today, cache = CacheService.getScriptCache(), hit = cache.get(ck);
  if (hit) { try { return JSON.parse(hit); } catch (e) { /* 重算 */ } }
  const out = {}, sh = liveSheet(), n = sh.getLastRow() - 1;
  const cut = Utilities.formatDate(new Date(Date.now() - 15 * 864e5), CONFIG.TIMEZONE, 'yyyy/MM/dd');
  const rank = { '': 0, '好': 1, '有瑕疵': 2, '不好': 3 };
  if (n > 0) sh.getRange(2, 1, n, 3).getValues().forEach(r => {
    const d = String(r[0]);
    if (d < cut || d >= today) return;
    const rec = arenaJson(r[2]);
    if (!rec) return;
    const st = rec.status || {}, ab = rec.absent || {};
    Object.keys(st).concat(Object.keys(ab)).forEach(k => {
      let base = st[k] || '', absent = !!ab[k];
      if (base === '未出席') { base = ''; absent = true; }
      if (!base && !absent) return;
      const m = out[k] = out[k] || {}, cur = m[d] || { b: '', a: false };   // 同一天好幾個地方：取最差的
      if (rank[base] > rank[cur.b]) cur.b = base;
      cur.a = cur.a || absent;
      m[d] = cur;
    });
  });
  try { cache.put(ck, JSON.stringify(out), 1800); } catch (e) { /* 太大就不快取 */ }
  return out;
}
function checkHistory(who, owners) {
  const can = who.teacher || isInspector(who.key), all = checkHistAll();
  owners = (owners || []).map(String);
  if (can && owners.indexOf('*') >= 0) return { ok: true, hist: all, all: true };   // 檢查的人：一次拿全班
  owners = owners.filter(k => can || k === who.key).slice(0, 10);
  const out = {};
  owners.forEach(k => { out[k] = all[k] || {}; });
  return { ok: true, hist: out };
}
function setCheckLive(who, date, rows) {
  const d = String(date || '');
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(d)) throw new Error('日期格式不對');
  if (d < ymd(new Date())) CacheService.getScriptCache().remove('chkhist:' + ymd(new Date()));   // 改了以前的紀錄：近兩週燈號重算
  return withLock(() => {
    const sh = liveSheet(), n = sh.getLastRow() - 1;
    const vals = n > 0 ? sh.getRange(2, 1, n, 4).getValues() : [];
    const index = new Map(vals.map((r, i) => [String(r[0]) + '|' + r[1], i]));
    const appends = new Map(), by = who.teacher ? '導師' : String(who.key);
    let saved = 0;
    rows.slice(0, 80).forEach(x => {
      const unit = String(x.unit || ''), rec = x.rec || {}, at = Number(rec.updatedAt) || 0;
      const s = JSON.stringify(rec);
      if (!unit || s.length > 40000) return;
      const row = [d, unit, s, at, by], i = index.get(d + '|' + unit);
      if (i == null) {   // 新的一列（同一批裡重複的，留最新的）
        if (!appends.has(unit) || appends.get(unit)[3] < at) appends.set(unit, row);
      } else if ((Number(vals[i][3]) || 0) < at) {   // 以最後儲存的為準
        sh.getRange(i + 2, 1, 1, 5).setValues([row]);
        saved++;
      }
    });
    if (appends.size) {
      const list = Array.from(appends.values());
      sh.getRange(sh.getLastRow() + 1, 1, list.length, 5).setValues(list);
      saved += list.length;
      // 只留最近 15 天（最舊的在最上面；近兩週的燈號要用）
      const cut = Utilities.formatDate(new Date(Date.now() - 15 * 864e5), CONFIG.TIMEZONE, 'yyyy/MM/dd');
      let old = 0;
      while (old < vals.length && String(vals[old][0]) < cut) old++;
      if (old) sh.deleteRows(2, old);
    }
    return { ok: true, saved: saved };
  });
}

// ── 🧹 掃地檢查加分：每天結算「昨天以前」的檢查結果（從「檢查即時狀態」讀），寫進「加扣分紀錄」（類別：整潔，登記人：系統）──
//   照片佐證：檢查的同學（衛生股長、外掃監督）每上傳一張照片 +0.05（導師拍的不算）
//   同一個掃區、同一位負責人：連續 5 次檢查都沒被扣分（沒有「不好」、沒有「未出席」）+0.5；連續 5 次都是「好」+1（取代 +0.5，不重複加）
//   掃地出席：連續 5 天都有出席 +0.1
//   沒被檢查、請假的那天不算一次，也不會中斷；加過分就重新數。系統加的分不會生寵物蛋。
const CLEAN_BONUS = { PHOTO: 0.05, N: 5, SAFE: 0.5, GOOD: 1, ATTEND: 0.1 };
function cleanBonusTick() {
  const props = PropertiesService.getScriptProperties(), K = 'CLEAN_BONUS';
  const today = ymd(new Date()), yest = ymd(new Date(Date.now() - 864e5));
  const S0 = arenaJson(props.getProperty(K));
  if (!S0) { props.setProperty(K, JSON.stringify({ last: yest, u: {}, a: {} })); return; }   // 第一次：從今天開始算
  if (S0.last >= yest) return;
  withLock(() => {
    const S = arenaJson(props.getProperty(K)) || S0;
    if (S.last >= yest) return;
    let roster = null;
    try { roster = getStudents().students; } catch (e) { /* 讀不到名單就不過濾 */ }
    const ok = k => !!k && k !== '值日生' && k !== CONFIG.TEACHER_NAME && (!roster || roster.indexOf(k) >= 0);
    const sh = liveSheet(), n = sh.getLastRow() - 1, byDay = {};
    if (n > 0) sh.getRange(2, 1, n, 3).getValues().forEach(r => {
      const d = String(r[0]), rec = arenaJson(r[2]);
      if (d > S.last && d < today && rec) (byDay[d] = byDay[d] || []).push({ unit: String(r[1]), rec: rec });
    });
    const out = [], now = new Date(), B = CLEAN_BONUS, r2 = x => Math.round(x * 100) / 100;
    const add = (d, k, p, why, tag) => out.push([toDate(d), k, p, '整潔', why, '系統', now, 'CB-' + d.replace(/\//g, '') + '-' + tag + '-' + k]);
    Object.keys(byDay).sort().forEach(d => {
      const att = {}, pics = {};
      byDay[d].forEach(x => {
        const rec = x.rec, st = rec.status || {}, ab = rec.absent || {}, place = String(rec.place || x.unit);
        Object.keys(st).concat(Object.keys(ab)).filter((k, i, a) => a.indexOf(k) === i).forEach(k => {
          if (!ok(k)) return;
          let base = st[k] || '', absent = !!ab[k];
          if (base === '未出席') { base = ''; absent = true; }
          if (!base && !absent) return;
          att[k] = absent ? 'abs' : att[k] || 'here';
          if (!base) { S.u[x.unit + '|' + k] = [0, 0]; return; }
          const c = S.u[x.unit + '|' + k] = S.u[x.unit + '|' + k] || [0, 0];   // [連續沒扣分, 連續好]
          if (base === '不好' || absent) { c[0] = 0; c[1] = 0; return; }
          c[0]++; c[1] = base === '好' ? c[1] + 1 : 0;
          if (c[1] >= B.N) { add(d, k, B.GOOD, '掃區連續 ' + B.N + ' 次「好」：' + place, 'G' + x.unit.length + x.unit.slice(-6)); c[0] = 0; c[1] = 0; }
          else if (c[0] >= B.N) { add(d, k, B.SAFE, '掃區連續 ' + B.N + ' 次沒被扣分：' + place, 'S' + x.unit.length + x.unit.slice(-6)); c[0] = 0; }
        });
        (rec.photos || []).forEach(p => { if (p && p.by && p.driveId && ok(p.by)) pics[p.by] = (pics[p.by] || 0) + 1; });
      });
      Object.keys(att).forEach(k => {
        S.a[k] = att[k] === 'abs' ? 0 : (S.a[k] || 0) + 1;
        if (S.a[k] >= B.N) { add(d, k, B.ATTEND, '掃地連續 ' + B.N + ' 天都有出席', 'A'); S.a[k] = 0; }
      });
      Object.keys(pics).forEach(k => add(d, k, r2(pics[k] * B.PHOTO), '掃地檢查拍照佐證 ' + pics[k] + ' 張（每張 +' + B.PHOTO + '）', 'P'));
    });
    if (out.length) {
      const ps = pointsSheet(), start = ps.getLastRow() + 1;
      ps.getRange(start, 1, out.length, HEAD_POINTS.length).setValues(out);
      ps.getRange(start, 1, out.length, 1).setNumberFormat('yyyy/mm/dd');
      ps.getRange(start, 7, out.length, 1).setNumberFormat('yyyy/mm/dd hh:mm');
    }
    S.last = yest;
    props.setProperty(K, JSON.stringify(S));
  });
}
/** 掃地檢查：某一天請假的同學（給檢查的人；只有假別和節次，沒有說明和假卡）→ { 同學: ['病假 第1節～第4節', …] } */
function cleanLeaves(date) {
  const d = /^\d{4}\/\d\d\/\d\d$/.test(String(date)) ? String(date) : ymd(new Date()), out = {}, cleaning = {}, ignored = ignoredStudents();
  const dayOfWeek = Number(Utilities.formatDate(Utilities.parseDate(d, CONFIG.TIMEZONE, 'yyyy/MM/dd'), CONFIG.TIMEZONE, 'u'));
  if (dayOfWeek > 5) return {ok:true,date:d,leaves:{},cleaningLeaves:{},cleaningWindow:'14:00～15:00'};
  const records=leaveRows();
  records.forEach(x => {
    if (ignored.has(x.key) || x.status === '已取消' || !x.key || x.from > d || x.to < d) return;
    const periods = leavePeriodsOn(x,d);
    if (!periods.length) return;
    const when = leavePeriodText(periods);
    (out[x.key] = out[x.key] || []).push(x.type + ' ' + when);
    if (periods.includes(6)) (cleaning[x.key] = cleaning[x.key] || []).push(x.type + ' ' + when);
  });
  const hm=Number(Utilities.formatDate(new Date(),CONFIG.TIMEZONE,'HHmm'));
  const showDonations=d===ymd(new Date()) && hm>=1000 && hm<1300 && records.some(x=>!ignored.has(x.key) && x.status!=='已取消' && x.type!=='曠課' && leavePeriodsOn(x,d).includes(4));
  return {ok:true,date:d,leaves:out,cleaningLeaves:cleaning,donations:showDonations?lunchDonationsForDay(d,records,lunchOrdersForDay(d)):[],cleaningWindow:'14:00～15:00'};
}

// ── ⚔️ 擂台賽：同學互相挑戰（英文單字／日文五十音）；雙方接受後同時開始，同一組題目、每題 5 秒，
//    先答錯（或超時）就停，答對多的贏（一樣多比總作答時間）；贏的人得到商店點數 1 點。同一對同學每天只能比 1 場。──
const SHEET_ARENA = '擂台賽';
const HEAD_ARENA = ['編號', '建立時間', '挑戰者', '對手', '科目', '狀態', '種子', '開始時間', '挑戰者成績', '對手成績', '勝方', '結束時間'];
const ARENA_BOT = '⚔️ 擂台賽';
const ARENA = { MAX_Q: 50, SEC: 5, WAIT_MIN: 30, SHOW_H: 24 };
const ARENA_SUBJ = { en: '英文', jp: '日文' };
const arenaSheet = () => textSheet(SHEET_ARENA, HEAD_ARENA, [1, 3, 4, 5, 6, 9, 10, 11]);
const arenaJson = s => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
function arenaRows() {
  const sh = arenaSheet(), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, HEAD_ARENA.length).getValues().map((r, i) => ({
    row: i + 2, id: String(r[0]), t: r[1] instanceof Date ? r[1].getTime() : Number(r[1]) || 0, a: String(r[2]), b: String(r[3]),
    subj: String(r[4]), status: String(r[5]), seed: Number(r[6]) || 0, start: Number(r[7]) || 0,
    ra: arenaJson(r[8]), rb: arenaJson(r[9]), win: String(r[10]), end: Number(r[11]) || 0,
  })).filter(x => x.id);
}
const arenaCache = () => CacheService.getScriptCache();
const arenaProg = (id, k) => arenaJson(arenaCache().get('ar:pg:' + id + ':' + k));
const arenaReadyOf = (id, k) => !!arenaCache().get('ar:rd:' + id + ':' + k);
const arenaDeadline = x => x.start + ARENA.MAX_Q * ARENA.SEC * 1000 + 90e3;
function arenaSet(x, cols) {   // cols：{ 欄位編號: 值 }
  const sh = arenaSheet();
  Object.keys(cols).forEach(c => sh.getRange(x.row, Number(c)).setValue(cols[c]));
}
/** 比完了：決定勝負、發 1 點商店點數、寄飛鴿傳書 */
function arenaFinish(x) {
  const ra = x.ra || arenaProg(x.id, x.a) || { n: 0, ms: 0 }, rb = x.rb || arenaProg(x.id, x.b) || { n: 0, ms: 0 };
  let win = '平手';
  if (Math.max(ra.n, rb.n) < 3) win = '不算數';   // 兩個人都沒答對 3 題以上：這場不算（不發點數、座位不顯示，同一對今天可以再比）
  else if (ra.n !== rb.n) win = ra.n > rb.n ? x.a : x.b;
  else if (ra.n > 0 && ra.ms !== rb.ms) win = ra.ms < rb.ms ? x.a : x.b;
  const now = Date.now();
  arenaSet(x, { 6: '完成', 9: JSON.stringify({ n: ra.n, ms: ra.ms }), 10: JSON.stringify({ n: rb.n, ms: rb.ms }), 11: win, 12: now });
  Object.assign(x, { status: '完成', ra: ra, rb: rb, win: win, end: now });
  const subj = ARENA_SUBJ[x.subj] || x.subj, score = ra.n + '：' + rb.n;
  const url = '\n' + CONFIG.SITE_URL + '#tab=arena';
  if (win === '不算數') {
    const t = subj + '擂台賽（' + score + '）兩個人都沒有答對 3 題以上，這場不算數。\n今天還可以再比一次！';
    botMail([[x.a, '⚔️ 你和 ' + x.b + ' 的' + t + url], [x.b, '⚔️ 你和 ' + x.a + ' 的' + t + url]], ARENA_BOT);
    return x;
  }
  if (win === '平手') {
    botMail([[x.a, '⚔️ 你和 ' + x.b + ' 的' + subj + '擂台賽平手（' + score + '，時間也一樣）！' + url], [x.b, '⚔️ 你和 ' + x.a + ' 的' + subj + '擂台賽平手（' + score + '，時間也一樣）！' + url]], ARENA_BOT);
    return x;
  }
  const lose = win === x.a ? x.b : x.a, wr = win === x.a ? ra : rb, lr = win === x.a ? rb : ra;
  const d = new Date(now);
  const sh = pointsSheet(), at = sh.getLastRow() + 1;
  sh.getRange(at, 1, 1, HEAD_POINTS.length).setValues([[d, win, 1, '擂台賽', subj + '擂台賽打敗 ' + faceCode(lose) + '（' + wr.n + '：' + lr.n + '）', ARENA_BOT, d, 'AR-' + x.id]]);
  sh.getRange(at, 1).setNumberFormat('yyyy/mm/dd');
  sh.getRange(at, 7).setNumberFormat('yyyy/mm/dd hh:mm');
  try { petLay(win, subj + '擂台賽打敗 ' + faceCode(lose), null, 1); } catch (e) { Logger.log('寵物蛋：' + e); }   // 🐾 擂台賽獲勝也算被加分，生一顆寵物蛋
  const tie = wr.n === lr.n ? '（答對題數一樣，你比較快）' : '';
  botMail([
    [win, '👑 你在' + subj + '擂台賽打敗了 ' + lose + '！（' + wr.n + '：' + lr.n + '）' + tie + '\n獲得商店點數 1 點，座位上也戴上了皇冠（顯示一天）。' + url],
    [lose, '😵 你在' + subj + '擂台賽輸給了 ' + win + '（' + lr.n + '：' + wr.n + '）。\n別灰心，多練習「📚 小練習」，明天再來挑戰！' + url],
  ], ARENA_BOT);
  return x;
}
/** 逾時的邀請、比太久沒結束的比賽：整理一下（要在 withLock 裡面呼叫） */
function arenaTidy(rows) {
  const now = Date.now();
  rows.forEach(x => {
    if ((x.status === '邀請' || x.status === '接受') && now - x.t > ARENA.WAIT_MIN * 60e3) { arenaSet(x, { 6: '逾時' }); x.status = '逾時'; }
    else if (x.status === '進行中' && now > arenaDeadline(x)) arenaFinish(x);
    else if (x.status === '進行中') {
      const pa = x.ra || arenaProg(x.id, x.a), pb = x.rb || arenaProg(x.id, x.b);
      if (pa && pa.done && pb && pb.done) { x.ra = pa; x.rb = pb; arenaFinish(x); }
    }
  });
  return rows;
}
const arenaActive = s => s === '邀請' || s === '接受' || s === '進行中';
function arenaState(who) {
  const me = who.teacher || who.role === 'G' ? '' : who.key, now = Date.now();
  let rows = arenaRows();
  if (rows.some(x => (arenaActive(x.status)))) rows = withLock(() => arenaTidy(arenaRows()));
  const mine = rows.filter(x => me && (x.a === me || x.b === me) && (arenaActive(x.status) || (x.status === '完成' && now - x.end < 10 * 60e3)))
    .map(x => {
      const opp = x.a === me ? x.b : x.a;
      return {
        id: x.id, a: x.a, b: x.b, subj: x.subj, status: x.status, t: x.t, start: x.start, seed: x.status === '進行中' ? x.seed : 0,
        readyA: arenaReadyOf(x.id, x.a), readyB: arenaReadyOf(x.id, x.b),
        opp: x.status === '完成' ? (x.a === opp ? x.ra : x.rb) : arenaProg(x.id, opp), win: x.win,
        ra: x.status === '完成' ? x.ra : null, rb: x.status === '完成' ? x.rb : null,
      };
    });
  const recent = rows.filter(x => x.status === '完成' && now - x.end < ARENA.SHOW_H * 3600e3)
    .map(x => ({ id: x.id, a: x.a, b: x.b, subj: x.subj, win: x.win, na: (x.ra || {}).n || 0, nb: (x.rb || {}).n || 0, end: x.end }));
  let wins = 0, losses = 0;
  if (me) rows.forEach(x => { if (x.status !== '完成' || (x.a !== me && x.b !== me) || x.win === '平手' || x.win === '不算數') return; if (x.win === me) wins++; else losses++; });
  const today = ymd(new Date());
  const played = me ? rows.filter(x => (x.a === me || x.b === me) && ymd(new Date(x.t)) === today && (arenaActive(x.status) || x.status === '完成')).map(x => (x.a === me ? x.b : x.a)) : [];
  // 全班都看得到：最近 30 天的比賽紀錄＋全部的戰績排行
  const pub = x => ({ id: x.id, a: x.a, b: x.b, subj: x.subj, win: x.win, na: (x.ra || {}).n || 0, nb: (x.rb || {}).n || 0, end: x.end });
  const hist = rows.filter(x => x.status === '完成' && now - x.end < 30 * 864e5).map(pub).slice(-300);
  const bd = {};
  rows.forEach(x => {
    if (x.status !== '完成' || x.win === '不算數') return;
    [x.a, x.b].forEach(k => { bd[k] = bd[k] || { k: k, w: 0, l: 0, d: 0 }; });
    if (x.win === '平手') { bd[x.a].d++; bd[x.b].d++; } else { bd[x.win].w++; bd[x.win === x.a ? x.b : x.a].l++; }
  });
  return { ok: true, me: me, now: Date.now(), mine: mine, recent: recent, hist: hist, board: Object.keys(bd).map(k => bd[k]), wins: wins, losses: losses, played: played, rules: ARENA };
}
function arenaChallenge(who, to, subj) {
  if (who.teacher) throw new Error('導師不能參加擂台賽');
  to = String(to || '');
  if (!ARENA_SUBJ[subj]) throw new Error('請選英文或日文');
  if (!to || to === who.key) throw new Error('請選一位同學');
  if (getStudents().students.indexOf(to) < 0) throw new Error('名單裡找不到這位同學');
  withLock(() => {
    const rows = arenaTidy(arenaRows()), today = ymd(new Date());
    const pair = rows.find(x => ((x.a === who.key && x.b === to) || (x.a === to && x.b === who.key)) && ymd(new Date(x.t)) === today && (arenaActive(x.status) || (x.status === '完成' && x.win !== '不算數')));
    if (pair) throw new Error(pair.status === '完成' ? '你們今天已經比過了，明天再來挑戰！' : '你們之間已經有一場挑戰還沒結束');
    const id = Utilities.getUuid().slice(0, 8), sh = arenaSheet(), at = sh.getLastRow() + 1;
    sh.getRange(at, 1, 1, HEAD_ARENA.length).setValues([[id, new Date(), who.key, to, subj, '邀請', '', '', '', '', '', '']]);
    botMail([[to, '⚔️ ' + who.key + ' 向你發起「' + ARENA_SUBJ[subj] + '擂台賽」挑戰！\n' + ARENA.WAIT_MIN + ' 分鐘內到「⚔️ 擂台」按「接受」，兩個人都按「我準備好了」就開始。' + '\n' + CONFIG.SITE_URL + '#tab=arena']], ARENA_BOT);
  });
  return arenaState(who);
}
function arenaRespond(who, id, act) {
  withLock(() => {
    const x = arenaTidy(arenaRows()).find(r => r.id === String(id));
    if (!x) throw new Error('找不到這場挑戰');
    if (act === 'cancel') {
      if (x.a !== who.key && x.b !== who.key) throw new Error('這不是你的挑戰');
      if (x.status !== '邀請' && x.status !== '接受') throw new Error('比賽已經開始或結束了');
      arenaSet(x, { 6: '取消' });
      botMail([[x.a === who.key ? x.b : x.a, '⚔️ ' + who.key + ' 取消了和你的' + (ARENA_SUBJ[x.subj] || '') + '擂台賽。']], ARENA_BOT);
      return;
    }
    if (x.b !== who.key) throw new Error('只有被挑戰的人可以接受或拒絕');
    if (x.status !== '邀請') throw new Error('這場挑戰已經' + x.status);
    if (act === 'no') {
      arenaSet(x, { 6: '拒絕' });
      botMail([[x.a, '⚔️ ' + who.key + ' 這次沒有接受你的' + (ARENA_SUBJ[x.subj] || '') + '擂台賽挑戰。']], ARENA_BOT);
      return;
    }
    arenaSet(x, { 6: '接受' });
    botMail([[x.a, '⚔️ ' + who.key + ' 接受了你的' + (ARENA_SUBJ[x.subj] || '') + '擂台賽挑戰！到「⚔️ 擂台」按「我準備好了」就開始。\n' + CONFIG.SITE_URL + '#tab=arena']], ARENA_BOT);
  });
  return arenaState(who);
}
/** 我準備好了：兩個人都準備好，就決定題目（種子）和開始時間（4 秒後，兩邊一起倒數） */
function arenaReady(who, id) {
  withLock(() => {
    const x = arenaTidy(arenaRows()).find(r => r.id === String(id));
    if (!x || (x.a !== who.key && x.b !== who.key)) throw new Error('找不到這場挑戰');
    if (x.status !== '接受') return;
    arenaCache().put('ar:rd:' + x.id + ':' + who.key, '1', 1800);
    const other = x.a === who.key ? x.b : x.a;
    if (!arenaReadyOf(x.id, other)) return;
    arenaSet(x, { 6: '進行中', 7: Math.floor(Math.random() * 2147483647) + 1, 8: Date.now() + 4000 });
  });
  return arenaState(who);
}
/** 作答進度（每答一題送一次；存在快取，不寫試算表）；done＝答錯或超時，比賽結束 */
function arenaProgress(who, id, n, ms, done) {
  n = Math.max(0, Math.min(ARENA.MAX_Q, Math.floor(Number(n) || 0)));
  ms = Math.max(0, Math.floor(Number(ms) || 0));
  const p = { n: n, ms: ms, done: !!done };
  arenaCache().put('ar:pg:' + id + ':' + who.key, JSON.stringify(p), 3600);
  if (done) withLock(() => {
    const x = arenaRows().find(r => r.id === String(id));
    if (!x || x.status !== '進行中' || (x.a !== who.key && x.b !== who.key)) return;
    if (n > 0 && ms < n * 250) p.n = 0;   // 太快了（不可能的速度）不算
    const col = x.a === who.key ? 9 : 10;
    arenaSet(x, { [col]: JSON.stringify(p) });
    x[col === 9 ? 'ra' : 'rb'] = p;
    const other = col === 9 ? (x.rb || arenaProg(x.id, x.b)) : (x.ra || arenaProg(x.id, x.a));
    if (other && other.done) { if (col === 9) x.rb = other; else x.ra = other; arenaFinish(x); }
  });
  return arenaState(who);
}

/** 把多個照片網址變成可點的「照片1、照片2…」（同一格、分行） */
function photoLinks(urls) {
  const list = String(urls || '').split('\n').map(s => s.trim()).filter(Boolean);
  const b = SpreadsheetApp.newRichTextValue().setText(list.map((_, i) => '照片' + (i + 1)).join('\n'));
  let pos = 0;
  list.forEach((u, i) => {
    const t = '照片' + (i + 1);
    b.setLinkUrl(pos, pos + t.length, u);
    pos += t.length + 1;
  });
  return b.build();
}

function uploadPhoto(req) {
  if (!req.data) throw new Error('沒有照片資料');
  const folder = photoFolder();
  const blob = Utilities.newBlob(Utilities.base64Decode(req.data), req.mimeType || 'image/jpeg', req.filename || 'photo.jpg');
  const file = folder.createFile(blob);
  if (req.description) file.setDescription(req.description);
  if (CONFIG.SHARE_PHOTOS) {
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* 學校帳號可能禁止公開分享 */ }
  }
  return { ok: true, id: file.getId(), url: file.getUrl() };
}

// ── 扣分統計 ──
// 扣分統計的欄位：名單 → 扣分 → 三次段考成績（導師自己填）→ 明細
const SCORE_COLS = ['科別', '座號', '姓名', '整潔不好次數', '整潔', '秩序', '其他', '合計', '第一次段考', '第二次段考', '第三次段考', '明細'];
const EXAM_COL = 9;   // 第一次段考在第 9 欄（I）
const EXAMS = ['第一次段考', '第二次段考', '第三次段考'];
const SHEET_EXAMRANK = '段考排名';
function ensureScoreSheet(withButton) {
  const ss = getSS();
  let sh = ss.getSheetByName(SHEET_SCORE);
  const isNew = !sh;
  if (isNew) sh = ss.insertSheet(SHEET_SCORE, 0);
  if (isNew) {
    sh.getRange('A1').setValue('扣分統計').setFontSize(16).setFontWeight('bold');
    sh.getRange('A3:C3').setValues([['每次「不好」扣', 1, '分']]);
    sh.getRange('A4:C4').setValues([['起始日期', '', '（空白＝不限）']]);
    sh.getRange('A5:C5').setValues([['結束日期', '', '（空白＝不限）']]);
    sh.getRange('B4:B5').setNumberFormat('yyyy/mm/dd');
    sh.getRange('A6').setValue('勾選即計算');
    sh.getRange('B6').insertCheckboxes();
    sh.getRange('A7').setValue('最後計算時間');
    sh.getRange('A3:A7').setFontWeight('bold');
    sh.getRange('B3:B6').setBackground('#fff8db');
    sh.setFrozenRows(SCORE_START_ROW - 1);
  }
  sh.getRange('A2').setValue('合併「檢查紀錄」的整潔「不好」與「加扣分紀錄」（秩序、整潔、其他）。段考成績直接填在 I～K 欄，按「段考排名」就能看到全班排名（多媒、資料各自排名後，依百分比合併）。').setFontColor('#6b7079');
  if (sh.getRange('A8').getValue() !== '段考欄填的是') {
    sh.getRange('A8').setValue('段考欄填的是').setFontWeight('bold').setFontColor(null);
    const b8 = sh.getRange('B8');
    b8.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['分數', '科排名'], true).build()).setBackground('#fff8db');
    if (!b8.getValue()) b8.setValue('分數');
  }
  sh.getRange('C8').setValue('（分數＝越高越好；科排名＝成績單上的科內名次。多媒、資料兩科怎麼混合排序，請看「段考排名」分頁最上面的說明）').setFontColor('#6b7079');
  if (withButton) ensureScoreButtons(sh);
  return sh;
}
/** 三顆按鈕：計算扣分、段考排名、重置扣分統計，並排在 D3 右邊（缺哪顆補哪顆，已經有的移到固定位置）。
 *  手機上的 Google 試算表 App 按不到圖片，請用選單「內掃檢查」 */
function ensureScoreButtons(sh) {
  const BTNS = [['computeScores', 'sum-button.png'], ['showExamRank', 'btn-rank.png'], ['resetScores', 'btn-reset.png']];
  const have = {};
  sh.getImages().forEach(img => { let fn = ''; try { fn = img.getScript(); } catch (e) { /* 沒有指定程式 */ } if (fn) have[fn] = img; });
  const errs = [];
  BTNS.forEach((b, i) => {
    let img = have[b[0]];
    if (!img) {
      try { img = sh.insertImage(CONFIG.SITE_URL + 'assets/' + b[1], 4, 3).assignScript(b[0]); }
      catch (e) { errs.push(b[0] + '：' + (e.message || e)); return; }
    }
    // 固定位置：D3 起，每顆往右 190 像素
    try { img.setWidth(180).setHeight(48).setAnchorCell(sh.getRange(3, 4)).setAnchorCellXOffset(i * 190).setAnchorCellYOffset(0); } catch (e) { errs.push(b[0] + ' 位置：' + (e.message || e)); }
  });
  sh.getRange('D8').setValue(errs.length ? '按鈕建立失敗（請改用選單「內掃檢查」）：' + errs.join('；') : '').setFontColor('#b42318');
}
const resetAt = () => Number(PropertiesService.getScriptProperties().getProperty('SCORE_RESET_AT') || 0);
// ── 📊 加扣分紀錄（最右邊的分頁）：每位同學的加分、扣分、合計，點數字看每一筆的原因、時間、登記人 ──
//    包含「加扣分紀錄」工作表，和掃地檢查的扣分（不好：扣分統計 B3 的分數；未出席：ABSENT_PER）。從「重置扣分統計」之後開始算。
function pointsBoard(who) {
  try { cleanBonusTick(); } catch (e) { Logger.log('掃地加分結算失敗：' + e); }
  const rst = resetAt(), tz = CONFIG.TIMEZONE, out = [];
  const mine = k => who.teacher || k === who.key;
  const psh = pointsSheet();
  if (psh.getLastRow() > 1) psh.getRange(2, 1, psh.getLastRow() - 1, HEAD_POINTS.length).getValues().forEach(r => {
    const k = String(r[1]).trim(), p = Number(r[2]) || 0;
    if (!k || !p || !mine(k)) return;
    const t = r[6] instanceof Date ? r[6].getTime() : r[0] instanceof Date ? r[0].getTime() : 0;
    if (t < rst) return;
    out.push({ key: k, p: p, cat: String(r[3]).trim(), reason: String(r[4]).trim(), by: String(r[5]).trim(), t: t,
      day: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy/MM/dd') : '', time: t ? Utilities.formatDate(new Date(t), tz, 'MM/dd HH:mm') : '' });
  });
  // 掃地檢查：同一天、同一處、同一人只算一次（和扣分統計一樣）
  const ssh = getSS().getSheetByName(SHEET_SCORE);
  const per = (ssh && Number(ssh.getRange('B3').getValue())) || 1, absentPer = Number(CONFIG.ABSENT_PER) || 0.1;
  const rec = getSS().getSheetByName(SHEET_RECORDS), seen = {};
  if (rec && rec.getLastRow() > 1) rec.getRange(2, 1, rec.getLastRow() - 1, HEAD_RECORDS.length).getValues().forEach(r => {
    const d = r[0] instanceof Date ? r[0] : new Date(r[0]), place = String(r[1]), k = String(r[2]).trim();
    if (!k || k === '值日生' || isNaN(d) || !mine(k) || recTime(d, r[6]) < rst) return;
    const st = String(r[7] || ''), day = Utilities.formatDate(d, tz, 'yyyy/MM/dd'), base = day + '|' + place + '|' + k;
    const add = (kind, p, why) => {
      if (seen[base + kind]) return;
      seen[base + kind] = true;
      out.push({ key: k, p: -p, cat: '整潔', reason: why + '：' + place + (r[3] ? '（' + String(r[3]).replace(/\s+/g, ' ') + '）' : ''), by: String(r[5]).trim() || '掃地檢查', t: d.getTime(), day: day, time: Utilities.formatDate(d, tz, 'MM/dd'), check: true });
    };
    if (!st || st.indexOf('不好') >= 0) add('|bad', per, '掃地檢查不好');
    if (st.indexOf('未出席') >= 0) add('|absent', absentPer, '掃地未出席');
  });
  try {
    leaveLatePenalties(rst).forEach(x => {
      if (!mine(x.key)) return;
      out.push({ key: x.key, p: x.p, cat: '請假', reason: '假卡' + (x.done ? '晚交 ' : '逾期未交 ') + x.days + ' 天（' + x.text + '）', by: '系統', t: x.t,
        day: Utilities.formatDate(new Date(x.t), tz, 'yyyy/MM/dd'), time: Utilities.formatDate(new Date(x.t), tz, 'MM/dd'), check: false });
    });
  } catch (e) { /* 請假資料讀不到就先不算 */ }
  try {
    hwLatePenalties(rst).forEach(x => {
      if (!mine(x.key)) return;
      out.push({ key: x.key, p: x.p, cat: '繳交', reason: homeworkPenaltyText(x), by: x.to, t: x.end,
        day: Utilities.formatDate(new Date(x.end), tz, 'yyyy/MM/dd'), time: Utilities.formatDate(new Date(x.end), tz, 'MM/dd'), check: false });
    });
  } catch (e) { /* 繳交資料讀不到就先不算 */ }
  out.sort((a, b) => b.t - a.t);
  return { ok: true, rows: out, all: !!who.teacher, students: who.teacher ? getStudents().students : [who.key],
    since: rst ? Utilities.formatDate(new Date(rst), tz, 'yyyy/MM/dd') : '' };
}

/** 檢查紀錄的時間：紀錄編號開頭是那一次檢查的開始時間（S20260924-0011…），沒有就用日期 */
function recTime(d, key) {
  const m = String(key || '').match(/^S(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() : d.getTime();
}
function computeScores() {
  try { cleanBonusTick(); } catch (e) { Logger.log('掃地加分結算失敗：' + e); }
  const ss = getSS();
  const sh = ensureScoreSheet(true);
  const per = Number(sh.getRange('B3').getValue()) || 1;
  const from = sh.getRange('B4').getValue(), to = sh.getRange('B5').getValue();
  const fromT = from instanceof Date ? new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime() : -Infinity;
  const toT = to instanceof Date ? new Date(to.getFullYear(), to.getMonth(), to.getDate(), 23, 59, 59).getTime() : Infinity;
  const rst = resetAt(); // 按過「重置扣分統計」：只算那之後的（紀錄本身都還在）

  const rec = getRecordsSheet();
  const last = rec.getLastRow();
  const data = last > 1 ? rec.getRange(2, 1, last - 1, HEAD_RECORDS.length).getValues() : [];
  const seen = {}, stats = {};
  const absentPer = Number(CONFIG.ABSENT_PER) || 0.1;
  data.forEach(r => {
    const d = r[0] instanceof Date ? r[0] : new Date(r[0]);
    const place = String(r[1]), who = String(r[2]).trim();
    if (!who || who === '值日生' || isNaN(d)) return;
    const t = d.getTime();
    if (t < fromT || t > toT || recTime(d, r[6]) < rst) return;
    // 狀態欄是空的＝舊紀錄（那時只記「不好」）
    const st = String(r[7] || ''), bad = !st || st.indexOf('不好') >= 0, absent = st.indexOf('未出席') >= 0;
    const s = stats[who] || (stats[who] = { n: 0, list: [], a: 0, alist: [] });
    const day = Utilities.formatDate(d, CONFIG.TIMEZONE, 'M/d');
    // 同一天、同一處、同一人只算一次（避免導師與股長重複記錄）；不好、未出席分開算
    const k = Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyyMMdd') + '|' + place + '|' + who;
    if (bad && !seen[k + '|bad']) { seen[k + '|bad'] = true; s.n++; s.list.push({ t: t, day: day }); }
    if (absent && !seen[k + '|absent']) { seen[k + '|absent'] = true; s.a++; s.alist.push({ t: t, day: day }); }
  });
  // 加扣分紀錄：依類別加總（整潔類併入整潔欄）
  const pts = {};
  const psh = pointsSheet();
  if (psh.getLastRow() > 1) {
    psh.getRange(2, 1, psh.getLastRow() - 1, 7).getValues().forEach(r => {
      const d = r[0] instanceof Date ? r[0] : new Date(r[0]);
      const who = String(r[1]).trim(), p = Number(r[2]) || 0, cat = String(r[3]).trim(), reason = String(r[4]).trim(), by = String(r[5]).trim();
      if (!who || !p || isNaN(d)) return;
      const t = d.getTime();
      if (t < fromT || t > toT) return;
      if (rst && (r[6] instanceof Date ? r[6].getTime() : t) < rst) return;
      const s = pts[who] || (pts[who] = { clean: 0, order: 0, other: 0, list: [] });
      if (cat === '整潔') s.clean += p; else if (cat === '秩序') s.order += p; else s.other += p;
      s.list.push({ t: t, text: Utilities.formatDate(d, CONFIG.TIMEZONE, 'M/d') + ' ' + cat + (p > 0 ? '+' : '') + p + ' ' + reason + (by ? '（' + by + '登記）' : '') });
    });
  }

  // 請假：登記超過 3 天還沒上傳假卡，每天扣分，算進「其他」
  try {
    leaveLatePenalties(rst).forEach(x => {
      if (x.t < fromT || x.t > toT) return;
      const s = pts[x.key] || (pts[x.key] = { clean: 0, order: 0, other: 0, list: [] });
      s.other = Math.round((s.other + x.p) * 100) / 100;
      s.list.push({ t: x.t, text: Utilities.formatDate(new Date(x.t), CONFIG.TIMEZONE, 'M/d') + ' 請假' + x.p + ' 假卡' + (x.done ? '晚交 ' : '逾期未交 ') + x.days + ' 天（' + x.text + '）' });
    });
  } catch (e) { Logger.log('請假逾期扣分計算失敗：' + e); }
  // 繳交追蹤：逾期每天扣分，算進「其他」
  try {
    hwLatePenalties(rst, toT).forEach(x => {
      if (x.end > toT && !x.extra) return;
      const s = pts[x.key] || (pts[x.key] = { clean: 0, order: 0, other: 0, list: [] });
      s.other = Math.round((s.other + x.p) * 100) / 100;
      s.list.push({ t: x.end, text: Utilities.formatDate(new Date(x.end), CONFIG.TIMEZONE, 'M/d') + ' 繳交' + x.p + ' ' + homeworkPenaltyText(x) });
    });
  } catch (e) { Logger.log('繳交逾期扣分計算失敗：' + e); }
  // 導師填的段考成績：先讀出來（依 科別＋座號＋姓名），重寫時放回去
  const exams = readExamScores(sh);

  let roster = [], className = '', err = '';
  try { const st = getStudents(); roster = st.students; className = st.className; } catch (e) { err = String(e.message || e); }
  Object.keys(stats).concat(Object.keys(pts)).forEach(who => { if (roster.indexOf(who) < 0) roster.push(who); });
  const rows = roster.map(who => {
    const s = stats[who] || { n: 0, list: [], a: 0, alist: [] };
    const q = pts[who] || { clean: 0, order: 0, other: 0, list: [] };
    const m = who.match(/^(\D*?)(\d+)(.*)$/) || [who, '', '', who];
    const days = [], count = {};
    s.list.sort((a, b) => a.t - b.t).forEach(x => { if (!count[x.day]) days.push(x.day); count[x.day] = (count[x.day] || 0) + 1; });
    const bad = days.map(dd => (count[dd] > 1 ? dd + '(' + count[dd] + ')' : dd)).join('、');
    const adays = [], acount = {};
    s.alist.sort((a, b) => a.t - b.t).forEach(x => { if (!acount[x.day]) adays.push(x.day); acount[x.day] = (acount[x.day] || 0) + 1; });
    const absentTxt = adays.map(dd => (acount[dd] > 1 ? dd + '(' + acount[dd] + ')' : dd)).join('、');
    const clean = Math.round((-s.n * per - s.a * absentPer + q.clean) * 100) / 100;   // 未出席每次 −0.1
    const total = Math.round((clean + q.order + q.other) * 100) / 100;
    const detail = [bad ? '整潔不好：' + bad : '', absentTxt ? '掃地未出席（每次 −' + absentPer + '）：' + absentTxt : '', q.list.sort((a, b) => a.t - b.t).map(x => x.text).join('\n')].filter(String).join('\n');
    const ex = exams[m[1] + '|' + m[2] + '|' + m[3]] || ['', '', ''];
    return [m[1], m[2], m[3], s.n, clean, q.order, q.other, total, ex[0], ex[1], ex[2], detail];
  });

  const W = SCORE_COLS.length;
  if (className) sh.getRange('A1').setValue('扣分統計（' + className + '）');
  sh.getRange(SCORE_START_ROW - 1, 1, 1, W).setValues([SCORE_COLS]).setFontWeight('bold').setBackground('#ede7fb');
  sh.getRange(SCORE_START_ROW - 1, EXAM_COL, 1, 3).setBackground('#dff3ea');
  sh.setColumnWidth(1, 50); sh.setColumnWidth(2, 50); sh.setColumnWidth(3, 90); sh.setColumnWidth(W, 360);
  for (let c = EXAM_COL; c < EXAM_COL + 3; c++) sh.setColumnWidth(c, 90);
  const lr = sh.getLastRow(), lc = Math.max(W, sh.getLastColumn());
  if (lr >= SCORE_START_ROW) {
    const old = sh.getRange(SCORE_START_ROW, 1, lr - SCORE_START_ROW + 1, lc);
    old.clearContent(); old.setBackground(null).setFontColor(null);
  }
  if (rows.length) {
    const rg = sh.getRange(SCORE_START_ROW, 1, rows.length, W);
    rg.setNumberFormat('@').setValues(rows).setVerticalAlignment('top');
    sh.getRange(SCORE_START_ROW, 4, rows.length, 5).setNumberFormat('+0;-0;0');
    sh.getRange(SCORE_START_ROW, 4, rows.length, 1).setNumberFormat('0');
    sh.getRange(SCORE_START_ROW, 8, rows.length, 1).setFontWeight('bold');
    sh.getRange(SCORE_START_ROW, EXAM_COL, rows.length, 3).setNumberFormat('0.##').setBackground('#f3fbf7')
      .setValues(rows.map(r => [r[8], r[9], r[10]]));
    sh.getRange(SCORE_START_ROW, W, rows.length, 1).setWrap(true);
    // 合計為負的標淺紅色，正的標淺綠色（段考欄不變色）
    rows.forEach((r, i) => {
      if (r[7] < 0) sh.getRange(SCORE_START_ROW + i, 1, 1, 8).setBackground('#fde8e8');
      else if (r[7] > 0) sh.getRange(SCORE_START_ROW + i, 1, 1, 8).setBackground('#e6f6ec');
    });
  } else {
    sh.getRange(SCORE_START_ROW, 1).setValue('（讀不到學生名單' + (err ? '：' + err : '') + '）');
  }
  sh.getRange('B7').setValue(new Date()).setNumberFormat('yyyy/mm/dd hh:mm');
  sh.getRange('D7').setValue(rst ? '上次重置：' + Utilities.formatDate(new Date(rst), CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm') + '（只算這之後的；所有紀錄仍保留在「加扣分紀錄」「檢查紀錄」）' : '').setFontColor('#b54708');
  sh.getRange('B6').setValue(false);
  const hit = rows.filter(r => r[7] < 0).length;
  try { ss.toast('已完成加總：全班 ' + rows.length + ' 人，' + hit + ' 人合計為負分', '內掃檢查', 4); } catch (e) { /* 從網頁呼叫時沒有畫面 */ }
}
/** 讀扣分統計裡的段考成績：{ '多|04|陳彥方': [第一次, 第二次, 第三次] } */
function readExamScores(sh) {
  const out = {};
  const lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < SCORE_START_ROW || lc < 3) return out;
  const head = sh.getRange(SCORE_START_ROW - 1, 1, 1, lc).getDisplayValues()[0].map(x => String(x).trim());
  const cols = EXAMS.map(n => head.indexOf(n));
  if (cols.every(c => c < 0)) return out;
  sh.getRange(SCORE_START_ROW, 1, lr - SCORE_START_ROW + 1, lc).getValues().forEach(r => {
    const k = String(r[0]).trim() + '|' + String(r[1]).trim() + '|' + String(r[2]).trim();
    const v = cols.map(c => (c >= 0 && r[c] !== '' && r[c] != null ? r[c] : ''));
    if (v.some(x => x !== '')) out[k] = v;
  });
  return out;
}
/** 段考排名（方法 A）：每次段考先在各科內排名（多媒、資料分開），換成百分比（科內名次 ÷ 該科人數），
 *  再依百分比排出全班名次；總名次依三次百分比的平均。latest＝最近一次有成績的段考（選位與各科段考獎勵用這個） */
function examRanks() {
  const sh = getSS().getSheetByName(SHEET_SCORE);
  if (!sh) return null;
  const ignored = ignoredStudents();
  const byRank = String(sh.getRange('B8').getValue()).indexOf('排名') >= 0; // 填的是科排名（越小越好）
  const ex = readExamScores(sh);
  const list = Object.keys(ex).map(k => {
    const p = k.split('|');
    return { key: p[0] + p[1] + p[2], dept: p[0], no: p[1], name: p[2], s: ex[k].map(v => (v === '' || isNaN(Number(v)) ? null : Number(v))) };
  }).filter(x => !ignored.has(x.key));
  // App 上傳的科排名：蓋過試算表裡同一次段考、同一科的成績
  const ups = examUploads(), upMode = {};
  ups.forEach((u, i) => Object.keys(u).forEach(d => {
    upMode[i + d] = true;
    list.forEach(x => { if (x.dept === d) x.s[i] = null; });
    Object.keys(u[d].rows).forEach(key => {
      if (ignored.has(key)) return;
      let x = list.find(y => y.key === key);
      if (!x) { const m = key.match(/^(\D+?)(\d+)(.*)$/) || [key, d, '', key]; x = { key: key, dept: d, no: m[2], name: m[3], s: [null, null, null] }; list.push(x); }
      x.s[i] = Number(u[d].rows[key]);
    });
  }));
  const has = [0, 1, 2].map(i => list.some(x => x.s[i] != null));
  if (!has.some(Boolean)) return null;
  // 依數值排名：同值同名次（1、1、3）；asc＝小的在前
  const rankBy = (arr, get, asc) => {
    const got = arr.filter(x => get(x) != null).sort((a, b) => (asc ? get(a) - get(b) : get(b) - get(a)));
    const r = {};
    got.forEach((x, i) => { r[x.key] = i && get(got[i - 1]) === get(x) ? r[got[i - 1].key] : i + 1; });
    return r;
  };
  const depts = [...new Set(list.map(x => x.dept))];
  const cuts = examCuts();
  const pts = periodPoints(cuts);
  const W = Number(CONFIG.RANK_POINT_WEIGHT) || 0;
  const per = [0, 1, 2].map(i => {
    const deptRank = {}, pct = {}, bonus = {}, score = {};
    if (!has[i]) return { deptRank: deptRank, pct: pct, bonus: bonus, score: score, rank: {} };
    depts.forEach(d => {
      const g = list.filter(x => x.dept === d && x.s[i] != null);
      const r = byRank || upMode[i + d] ? Object.fromEntries(g.map(x => [x.key, x.s[i]])) : rankBy(g, x => x.s[i], false);
      g.forEach(x => { deptRank[x.key] = r[x.key]; pct[x.key] = r[x.key] / g.length; });
    });
    // 綜合分數＝(1 − 百分比) × 100 ＋ 期間加扣分 × 權重；班名次依綜合分數（越高越前面）
    list.forEach(x => {
      if (pct[x.key] == null) return;
      bonus[x.key] = (pts[i][x.key] || 0);
      score[x.key] = Math.round(((1 - pct[x.key]) * 100 + bonus[x.key] * W) * 1e4) / 1e4;
    });
    return { deptRank: deptRank, pct: pct, bonus: bonus, score: score, rank: rankBy(list, x => (score[x.key] == null ? null : score[x.key]), false) };
  });
  list.forEach(x => {
    const v = [0, 1, 2].map(i => per[i].pct[x.key]).filter(y => y != null);
    x.avgPct = v.length ? v.reduce((t, y) => t + y, 0) / v.length : null;
  });
  const overall = rankBy(list, x => (x.avgPct == null ? null : Math.round(x.avgPct * 1e6) / 1e6), true);
  const latest = has.lastIndexOf(true);
  return { list: list, per: per, overall: overall, latest: latest, latestRank: per[latest].rank, label: EXAMS[latest], byRank: byRank, cuts: cuts };
}
/** 各次段考的結算時間（毫秒）；還沒結算的是 0 */
function examCuts() {
  const props = PropertiesService.getScriptProperties();
  return [0, 1, 2].map(i => Number(props.getProperty('EXAM_CUT_' + (i + 1)) || 0));
}
/** 加扣分依「登記時間」分到各次段考：第 N 次＝(第 N−1 次結算, 第 N 次結算]，還沒結算的算到現在 */
function periodPoints(cuts) {
  const out = [{}, {}, {}];
  const psh = pointsSheet();
  if (psh.getLastRow() < 2) return out;
  psh.getRange(2, 1, psh.getLastRow() - 1, 7).getValues().forEach(r => {
    const who = String(r[1]).trim(), p = Number(r[2]) || 0;
    const t = r[6] instanceof Date ? r[6].getTime() : r[0] instanceof Date ? r[0].getTime() : 0;
    if (!who || !p || !t) return;
    let i = 0;
    while (i < 2 && cuts[i] && t > cuts[i]) i++;
    out[i][who] = (out[i][who] || 0) + p;
  });
  return out;
}
/** 現場選位用：依第 N 次段考的班名次排好的名單（沒有成績的放最後） */
function rankOrder(who, exam) {
  if (!who.teacher && (who.role === 'G' || getStudents().students.indexOf(who.key) < 0)) throw new Error('只有本班同學和導師可以查看選位排序');
  const i = Math.max(0, Math.min(2, Number(exam) || 0));
  const R = examRanks();
  const all = getStudents().students;
  if (!R || !Object.keys(R.per[i].rank).length) throw new Error(EXAMS[i] + '還沒有成績，請先在「扣分統計」填成績並按「段考排名」');
  const rk = R.per[i].rank;
  const ranked = all.filter(k => rk[k]).sort((a, b) => rk[a] - rk[b] || a.localeCompare(b));
  const P = R.per[i], detail = {};
  ranked.forEach(k => { detail[k] = { dr: P.deptRank[k], pct: Math.round(P.pct[k] * 1000) / 10, bonus: P.bonus[k] || 0, score: P.score[k], rank: rk[k] }; });
  return { ok: true, order: ranked.concat(all.filter(k => !rk[k])), noRank: all.filter(k => !rk[k]), label: EXAMS[i] + '班名次', url: rankSheetUrl(), detail: detail, weight: Number(CONFIG.RANK_POINT_WEIGHT) || 0 };
}
/** 導師在 App 上傳的科排名：[{ 多: { rows: { 學生: 科名次 }, t, file }, 料: {…} }, 第二次, 第三次] */
function examUploads() {
  const props = PropertiesService.getScriptProperties();
  return [0, 1, 2].map(i => { try { return JSON.parse(props.getProperty('EXAM_UP_' + (i + 1)) || '{}'); } catch (e) { return {}; } });
}
/** 上傳一科的科排名（rows：[{ key: 學生, rank: 科內名次 }]）。兩科都上傳後：
 *  第一次排這次段考就記下結算時間（這段期間的加扣分到此為止），更新「段考排名」表、唯讀排名表、各科段考獎勵交換位置卡 */
function examUpload(who, exam, dept, rows, file) {
  if (!who.teacher) throw new Error('只有導師可以上傳段考排名');
  const i = Math.round(Number(exam));
  if (!(i >= 0 && i <= 2)) throw new Error('請選第幾次段考');
  if (dept !== '多' && dept !== '料') throw new Error('請選多媒科或資料科');
  const students = getStudents().students, map = {};
  (rows || []).forEach(r => { const k = String(r.key || ''), n = Number(r.rank); if (students.indexOf(k) >= 0 && k.indexOf(dept) === 0 && n >= 1 && n <= 200) map[k] = Math.round(n); });
  if (!Object.keys(map).length) throw new Error('檔案裡沒有對到任何' + (dept === '多' ? '多媒科' : '資料科') + '的同學');
  let both = false;
  withLock(() => {
    const props = PropertiesService.getScriptProperties(), all = examUploads();
    all[i][dept] = { rows: map, t: Date.now(), file: String(file || '').slice(0, 60) };
    props.setProperty('EXAM_UP_' + (i + 1), JSON.stringify(all[i]));
    both = !!(all[i]['多'] && all[i]['料']);
    if (both && !examCuts()[i]) props.setProperty('EXAM_CUT_' + (i + 1), String(Date.now()));
  });
  if (both) { try { showExamRank(); } catch (e) { Logger.log('段考排名表更新失敗：' + e); } }
  return { ok: true, n: Object.keys(map).length, both: both, up: examUploads().map(u => Object.fromEntries(Object.keys(u).map(d => [d, { n: Object.keys(u[d].rows).length, t: u[d].t, file: u[d].file }]))), cuts: examCuts() };
}
/** 按鈕「段考排名」：更新「段考排名」工作表並切換過去；也會依最近一次段考發放各科獎勵交換位置卡 */
function showExamRank() {
  const ss = getSS();
  let R = examRanks();
  if (R && !R.cuts[R.latest]) { // 第一次排這次段考：記下結算時間，之後的加扣分算到下一次段考
    PropertiesService.getScriptProperties().setProperty('EXAM_CUT_' + (R.latest + 1), String(Date.now()));
    R = examRanks();
  }
  if (!R) { try { SpreadsheetApp.getUi().alert('「扣分統計」的 I～K 欄（第一次～第三次段考）還沒有成績。'); } catch (e) { /* 沒有畫面 */ } return; }
  let sh = ss.getSheetByName(SHEET_EXAMRANK);
  if (!sh) sh = ss.insertSheet(SHEET_EXAMRANK, 1);
  sh.clear();
  // 每次段考 4 欄，標題都寫明是第幾次（第一次 科內名次、第一次 百分比、第一次 班名次…）
  const head = ['總名次', '科別', '座號', '姓名', '平均百分比'].concat(EXAMS.reduce((a, n) => {
    const w = n.replace('段考', '');
    return a.concat([n + (R.byRank ? '（科排名）' : '（分數）'), w + ' 科內名次', w + ' 百分比', w + ' 期間加扣分', w + ' 班名次']);
  }, []));
  const rows = R.list.slice().sort((a, b) => (R.overall[a.key] || 999) - (R.overall[b.key] || 999) || a.key.localeCompare(b.key))
    .map(x => [R.overall[x.key] || '', x.dept, x.no, x.name, x.avgPct == null ? '' : x.avgPct]
      .concat([0, 1, 2].reduce((a, i) => a.concat([x.s[i] == null ? '' : x.s[i], R.per[i].deptRank[x.key] || '', R.per[i].pct[x.key] == null ? '' : R.per[i].pct[x.key],
        R.per[i].bonus[x.key] == null ? '' : R.per[i].bonus[x.key], R.per[i].rank[x.key] || '']), [])));
  sh.getRange(1, 1).setValue('段考排名（' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm') + ' 更新）').setFontSize(14).setFontWeight('bold');
  // 排名方式說明（兩科考的科目不同，分數不能直接比，所以用百分比混合排序）
  const note = [
    '【全班兩科混合排序的方式】',
    '多媒科和資料科段考的科目不一樣，分數不能直接互相比較，所以用「百分比」把兩科放在一起排：',
    '① 科內排名：每次段考，多媒科的同學只和多媒科比、資料科的同學只和資料科比，排出「科內名次」（同分同名次）。' + (R.byRank ? '目前「扣分統計」B8 選的是「科排名」，所以直接用填進去的科內名次。' : ''),
    '② 換成百分比：百分比＝科內名次 ÷ 該科有成績的人數。例如多媒 18 人中第 3 名＝16.7%；資料 26 人中第 5 名＝19.2%。百分比越小越前面。',
    '③ 班名次＝段考表現＋那段期間的加扣分：綜合分數＝(100 − 百分比) ＋ 期間加扣分 × ' + (Number(CONFIG.RANK_POINT_WEIGHT) || 0) + '，由高到低排。（加扣分 1 分≈往前或往後 1 個百分點）',
    '　期間：第一次段考＝開學～第一次按「段考排名」的時間；第二次＝那之後～第二次段考第一次按「段考排名」；第三次以此類推。' + periodText(R.cuts),
    '④ 總名次：把已經有成績的各次段考百分比平均，再由小到大排。',
    '例子：多媒某同學 70 分，是多媒第 1 名（18 人，5.6%）；資料某同學 90 分，是資料第 2 名（26 人，7.7%）→ 多媒這位同學排在前面，因為他在自己科裡的表現比較前面。',
    '用途：現場選位與依序選工作依班名次排序。段考獎勵另依科內名次：多媒科前 2 名、資料科前 3 名，每人 1 張交換位置卡；另依該次班名次，前 10 名每人 5 個孵蛋器，兩種獎勵可兼得；每學期每次段考各發一次，更新排名不重發。',
    '成績填在「扣分統計」的 I～K 欄；B8 可以選填「分數」（越高越好）或「科排名」（成績單上的科內名次）。',
  ].join('\n');
  sh.getRange(2, 1, 1, head.length).merge().setWrap(true).setVerticalAlignment('top').setFontColor('#3d4250').setBackground('#f6f7fb');
  const n1 = note.indexOf('】') + 1; // 標題粗體
  sh.getRange(2, 1).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(note).setTextStyle(0, n1, SpreadsheetApp.newTextStyle().setBold(true).build()).build());
  sh.setRowHeight(2, 230);
  sh.getRange(3, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#dff3ea').setWrap(true).setVerticalAlignment('middle');
  ['#e3edff', '#fff1d6', '#f3e3ff'].forEach((c, i) => sh.getRange(3, 6 + i * 5, 1, 5).setBackground(c)); // 三次段考用不同底色分開
  sh.setRowHeight(3, 36);
  if (rows.length) {
    sh.getRange(4, 1, rows.length, head.length).setValues(rows);
    sh.getRange(4, 5, rows.length, 1).setNumberFormat('0.0%');
    [0, 1, 2].forEach(i => { sh.getRange(4, 8 + i * 5, rows.length, 1).setNumberFormat('0.0%'); sh.getRange(4, 9 + i * 5, rows.length, 1).setNumberFormat('+0;-0;0'); });
  }
  sh.getRange(4, 1, Math.max(1, rows.length), 1).setFontWeight('bold');
  rows.forEach((r, i) => { if (r[0] && r[0] <= 5) sh.getRange(4 + i, 1, 1, head.length).setBackground('#fff4cc'); });
  sh.setFrozenRows(3);
  try { grantRankCards(true); } catch (e) { Logger.log('發卡失敗：' + e); }
  try { publishRankCopy(head, rows, note); } catch (e) { Logger.log('唯讀排名表更新失敗：' + e); }
  ss.setActiveSheet(sh);
  try { ss.toast('已排出 ' + rows.length + ' 人的名次', '段考排名', 4); } catch (e) { /* 從編輯器執行 */ }
}
/** 唯讀的排名表：另一份試算表（知道連結的人只能檢視），只放名次、百分比、期間加扣分，不放分數和身分證字號。
 *  每次按「段考排名」都會更新；現場選位畫面會附上連結 */
function publishRankCopy(head, rows, note) {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const id = props.getProperty('PUBLIC_RANK_ID');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(CONFIG.CLASS_NAME + ' 段考班名次（唯讀）');
    const f = DriveApp.getFileById(ss.getId());
    try { f.moveTo(getRootFolder()); } catch (e) { /* 留在我的雲端硬碟 */ }
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); // 只能檢視
    f.setShareableByEditors(false);
    props.setProperty('PUBLIC_RANK_ID', ss.getId());
  }
  // 拿掉分數欄（第 6、11、16 欄：各次段考的分數），其他照抄
  const drop = new Set([5, 10, 15]);
  const keep = (arr) => arr.filter((_, i) => !drop.has(i));
  const h = keep(head), data = rows.map(keep);
  const sh = ss.getSheets()[0];
  sh.clear();
  sh.setName('班名次');
  sh.getRange(1, 1).setValue(CONFIG.CLASS_NAME + ' 段考班名次（' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm') + ' 更新，只供檢視）').setFontSize(14).setFontWeight('bold');
  sh.getRange(2, 1, 1, h.length).merge().setValue(note.replace(/成績填在.*$/m, '').trim()).setWrap(true).setVerticalAlignment('top').setBackground('#f6f7fb');
  sh.setRowHeight(2, 230);
  sh.getRange(3, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#dff3ea').setWrap(true);
  ['#e3edff', '#fff1d6', '#f3e3ff'].forEach((c, i) => sh.getRange(3, 6 + i * 4, 1, 4).setBackground(c));
  if (data.length) {
    sh.getRange(4, 1, data.length, h.length).setValues(data);
    sh.getRange(4, 5, data.length, 1).setNumberFormat('0.0%');
    [0, 1, 2].forEach(i => { sh.getRange(4, 7 + i * 4, data.length, 1).setNumberFormat('0.0%'); sh.getRange(4, 8 + i * 4, data.length, 1).setNumberFormat('+0;-0;0'); });
  }
  sh.setFrozenRows(3);
  return ss.getUrl();
}
function rankSheetUrl() {
  const id = PropertiesService.getScriptProperties().getProperty('PUBLIC_RANK_ID');
  return id ? 'https://docs.google.com/spreadsheets/d/' + id + '/view' : '';
}
/** 試算表選單：清除導師測試時買的、送出去的配件，和導師用過的特殊道具（煙火、小太陽、抽籤卡…）。
 *  不會真的刪掉：整列搬到「已清除的測試資料」工作表，需要時可以搬回去 */
function clearTeacherTestItems() {
  const T = CONFIG.TEACHER_NAME;
  let ui = null;
  try { ui = SpreadsheetApp.getUi(); } catch (e) { /* 從編輯器執行 */ }
  const inv = getSheet(SHEET_INV, HEAD_INV), sp = getSheet(SHEET_SPEND, HEAD_SPEND);
  const invRowsAll = inv.getLastRow() > 1 ? inv.getRange(2, 1, inv.getLastRow() - 1, HEAD_INV.length).getValues() : [];
  const spRowsAll = sp.getLastRow() > 1 ? sp.getRange(2, 1, sp.getLastRow() - 1, HEAD_SPEND.length).getValues() : [];
  const invHit = invRowsAll.map((r, i) => (String(r[5]) === T || String(r[1]) === T ? i : -1)).filter(i => i >= 0); // 導師買的（含送人的）、導師擁有的
  const spHit = spRowsAll.map((r, i) => (String(r[1]) === T ? i : -1)).filter(i => i >= 0);                         // 導師用過的特殊道具
  if (!invHit.length && !spHit.length) { if (ui) ui.alert('沒有找到導師測試的道具。'); return; }
  const who = {};
  invHit.forEach(i => { if (String(invRowsAll[i][1]) !== T) who[String(invRowsAll[i][1])] = 1; });
  const msg = '找到：\n・導師買的／送出去的配件 ' + invHit.length + ' 個' + (Object.keys(who).length ? '（目前在 ' + Object.keys(who).join('、') + ' 身上）' : '') +
    '\n・導師用過的特殊道具 ' + spHit.length + ' 筆（煙火、小太陽、小雨傘、抽籤卡…）\n\n要清除嗎？（會搬到「已清除的測試資料」工作表，不是真的刪掉）';
  if (ui && ui.alert('清除導師測試的道具', msg, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  withLock(() => {
    const bin = getSheet('已清除的測試資料', ['清除時間', '來源工作表', '原本的資料…']);
    const now = new Date();
    const moved = invHit.map(i => [now, SHEET_INV].concat(invRowsAll[i])).concat(spHit.map(i => [now, SHEET_SPEND].concat(spRowsAll[i])));
    const w = Math.max.apply(null, moved.map(r => r.length));
    bin.getRange(bin.getLastRow() + 1, 1, moved.length, w).setValues(moved.map(r => r.concat(Array(w - r.length).fill(''))));
    // 由下往上刪，列號才不會跑掉
    invHit.slice().reverse().forEach(i => inv.deleteRow(i + 2));
    spHit.slice().reverse().forEach(i => sp.deleteRow(i + 2));
  });
  CacheService.getScriptCache().remove('ACC_CATALOG');
  if (ui) ui.alert('完成：已清除 ' + invHit.length + ' 個配件、' + spHit.length + ' 筆特殊道具。同學的大頭照裝飾會自動拿掉這些配件。');
}
function periodText(cuts) {
  const f = t => Utilities.formatDate(new Date(t), CONFIG.TIMEZONE, 'M/d HH:mm');
  const parts = cuts.map((c, i) => c ? EXAMS[i] + '結算於 ' + f(c) : '').filter(Boolean);
  return parts.length ? '（' + parts.join('；') + '）' : '';
}
/** 試算表選單：重新設定段考結算時間（下次按「段考排名」時重新記） */
function resetExamCuts() {
  const props = PropertiesService.getScriptProperties();
  ['EXAM_CUT_1', 'EXAM_CUT_2', 'EXAM_CUT_3'].forEach(k => props.deleteProperty(k));
  try { SpreadsheetApp.getUi().alert('已清除三次段考的結算時間。下次按「段考排名」時，最近一次段考會以那時候重新結算。'); } catch (e) { /* 編輯器 */ }
}
/** 按鈕「重置扣分統計」：之後只算重置以後的扣分／加扣分（紀錄永遠保留，不會刪除） */
function resetScores() {
  let ui = null;
  try { ui = SpreadsheetApp.getUi(); } catch (e) { /* 從編輯器執行 */ }
  if (ui && ui.alert('重置扣分統計', '重置後，「扣分統計」和 App 上的加扣分會從現在重新開始算。\n「加扣分紀錄」「檢查紀錄」的每一筆都會永遠保留，不會刪除。\n\n確定要重置嗎？', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  PropertiesService.getScriptProperties().setProperty('SCORE_RESET_AT', String(Date.now()));
  computeScores();
}

// ── helpers ──
function getSS() {
  return CONFIG.SHEET_ID ? SpreadsheetApp.openById(CONFIG.SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function getSheet(name, head) {
  const ss = getSS();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#ede7fb');
    sh.setFrozenRows(1);
  }
  return sh;
}

function getRecordsSheet() {
  let sh = getSS().getSheetByName(SHEET_RECORDS);
  if (!sh) {
    sh = getSheet(SHEET_RECORDS, HEAD_RECORDS);
    sh.hideColumns(COL_KEY);
    sh.setColumnWidth(2, 150); sh.setColumnWidth(3, 120); sh.setColumnWidth(4, 280);
  }
  return sh;
}

function toDate(s) {
  try { return Utilities.parseDate(String(s), CONFIG.TIMEZONE, 'yyyy/MM/dd'); } catch (e) { return new Date(); }
}

function getRootFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* 資料夾被刪除，重新建立 */ }
  }
  const it = DriveApp.getFoldersByName(CONFIG.FOLDER_NAME);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.FOLDER_NAME);
  props.setProperty('FOLDER_ID', folder.getId());
  return folder;
}

function getFaceFolder() {
  const root = getRootFolder();
  const it = root.getFoldersByName(CONFIG.FACE_FOLDER);
  return it.hasNext() ? it.next() : root.createFolder(CONFIG.FACE_FOLDER);
}

/** 掃地檢查的照片：全部放在「內掃檢查」資料夾（不分日期，檔名開頭就是日期時間） */
function photoFolder() {
  const root = getRootFolder();
  const it = root.getFoldersByName(CONFIG.PHOTO_FOLDER);
  return it.hasNext() ? it.next() : root.createFolder(CONFIG.PHOTO_FOLDER);
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ════════ 📝 請假：同學登記、上傳簽好章的假卡；導師看總表、確認或退回 ════════
const SHEET_LEAVE = '請假';
const HEAD_LEAVE = ['編號', '登記時間', '同學', '假別', '開始日期', '開始節', '結束日期', '結束節', '說明', '狀態', '假卡', '導師備註', '登記人', '更新時間', '假卡上傳時間', '取消人', '指定節次'];
const LEAVE_TYPES = ['事假', '病假', '公假', '喪假', '生理假', '身心調適假'];
const LEAVE_BOT = '📝 請假通知';
// 狀態：已登記（還沒交假卡）→ 已上傳假卡（等導師確認）→ 已確認；或 退回、已取消
const leaveSheet = () => {
  const sh=textSheet(SHEET_LEAVE,HEAD_LEAVE,[5,7]);
  if(sh.getRange(1,17).getValue()!==HEAD_LEAVE[16])sh.getRange(1,17).setValue(HEAD_LEAVE[16]);
  return sh;
};
function leaveRows() {
  const sh = getSS().getSheetByName(SHEET_LEAVE);
  if (!sh || sh.getLastRow() < 2) return [];
  const d = v => (v instanceof Date ? ymd(v) : String(v).replace(/^'/, '').trim());
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_LEAVE.length).getValues().map((r, i) => ({
    row: i + 2, id: String(r[0]), t: r[1] instanceof Date ? r[1].getTime() : 0, time: r[1] instanceof Date ? Utilities.formatDate(r[1], CONFIG.TIMEZONE, 'MM/dd HH:mm') : '',
    key: String(r[2]).trim(), type: String(r[3]), from: d(r[4]), fromP: Number(r[5]) || 0, to: d(r[6]), toP: Number(r[7]) || 0, note: String(r[8]),
    status: String(r[9]), cards: String(r[10] || '').split(',').filter(String), reply: String(r[11]), by: String(r[12]),
    cardT: r[14] instanceof Date ? r[14].getTime() : 0,   // 第一次上傳假卡的時間（算「登記 → 上傳假卡」花了幾天）
    upd: r[13] instanceof Date ? r[13].getTime() : 0, cancelBy: String(r[15] || ''), periods: arenaJson(String(r[16] || '')) || null,
  })).filter(x => x.id);
}
const leavePub = x => ({ id: x.id, time: x.time, t: x.t, cardT: x.cardT, key: x.key, type: x.type, from: x.from, fromP: x.fromP, to: x.to, toP: x.toP, periods: x.periods || null, note: x.note, status: x.status, cards: x.cards, reply: x.reply, by: x.by });
function leavePeriodsOn(x, day) {
  if (day < x.from || day > x.to || !dutySchoolDay(day)) return [];
  if (x.from === x.to && Array.isArray(x.periods)) return x.periods;
  const first = day === x.from ? Number(x.fromP) : 0;
  const last = day === x.to ? Number(x.toP) : 7;
  return Array.from({length:Math.max(0,last-first+1)},(_,i)=>first+i);
}
function leavePeriodText(periods) {
  const list = [...new Set(periods)].sort((a,b)=>a-b), groups=[];
  for (const p of list) {
    const tail = groups[groups.length-1];
    if (tail && p===tail[1]+1) tail[1]=p;
    else groups.push([p,p]);
  }
  return groups.map(([a,b])=>PERIOD(a)+(a===b?'':'～'+PERIOD(b))).join('、');
}
function selectedLeavePeriods(r) {
  if (r.periods == null) return null;
  if (r.from !== (r.to || r.from)) throw new Error('點選節次請使用同一天；跨日請假請用起訖節次');
  if (!Array.isArray(r.periods) || !r.periods.length || r.periods.some(p=>!Number.isInteger(p)||p<0||p>7)) throw new Error('請點選有效的請假節次');
  return [...new Set(r.periods)].sort((a,b)=>a-b);
}
const PERIOD = p => (Number(p) === 0 ? '早自習' : '第' + p + '節');
const leaveText = x => x.periods && x.from===x.to ? x.type+'：'+x.from.slice(5)+' '+leavePeriodText(x.periods) : x.type + '：' + x.from.slice(5) + ' ' + PERIOD(x.fromP) + (x.from === x.to ? (x.fromP === x.toP ? '' : '～' + PERIOD(x.toP)) : ' ～ ' + x.to.slice(5) + ' ' + PERIOD(x.toP));
/** 請假逾期：登記後超過 LEAVE_LATE_DAYS 天還沒上傳假卡 → 只寄一次飛鴿傳書給同學（任何人打開 App 讀請假時檢查） */
// 公假：線下流程是公差單（填寫公差單 → 導師簽名 → 教官簽名）
const leaveDoc = x => (x && x.type === '公假' ? '公差單' : '假卡');
const leaveFlow = x => (x && x.type === '公假' ? '填寫公差單 → 導師簽名 → 教官簽名' : '家長簽名 → 導師簽名 → 教官室等處室');
function leaveCardDeadline(item, records) {
  const absences = records.filter(row => row.key === item.key && row.status !== '已取消');
  let remaining = Number(CONFIG.LEAVE_LATE_DAYS) || 3;
  let day = item.to;
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(day)) return 0;
  while (remaining > 0) {
    day = dutyDateAdd(day, 1);
    if (!dutySchoolDay(day)) continue;
    const periods = new Set();
    for (const row of absences) {
      if (row.from > day || row.to < day) continue;
      leavePeriodsOn(row, day).filter(p=>p>0).forEach(p=>periods.add(p));
    }
    if (periods.size < 7) remaining--;
  }
  return Utilities.parseDate(dutyDateAdd(day, 1), CONFIG.TIMEZONE, 'yyyy/MM/dd').getTime();
}

function assertLeaveSchoolDays(from, to) {
  [from, to].forEach(value => {
    if (!/^\d{4}\/\d\d\/\d\d$/.test(String(value))) throw new Error('請選擇日期');
    const date = new Date(String(value).replace(/\//g, '-') + 'T12:00:00+08:00');
    if (isNaN(date.getTime()) || ymd(date) !== value) throw new Error('請選擇有效日期');
    const weekday = Number(Utilities.formatDate(date, CONFIG.TIMEZONE, 'u'));
    if (weekday > 5) throw new Error('星期六、日不需登記請假，請選擇週一至週五的上課日');
  });
}
function assertLeaveAvailable(records, item, exceptId) {
  assertLeaveSchoolDays(item.from, item.to);
  const overlaps = records.some(row => {
    if (row.key !== item.key || row.id === exceptId || row.status === '已取消') return false;
    const first = row.from > item.from ? row.from : item.from;
    const last = row.to < item.to ? row.to : item.to;
    for (let day=first; day<=last; day=dutyDateAdd(day,1)) {
      const occupied = new Set(leavePeriodsOn(row,day));
      if (leavePeriodsOn(item,day).some(p=>occupied.has(p))) return true;
    }
    return false;
  });
  if (overlaps) throw new Error('這位同學在所選日期與節次已有請假或曠課紀錄');
}

function leaveTick() {
  const props = PropertiesService.getScriptProperties(), K = 'LEAVE_LATE_SENT';
  const sent = JSON.parse(props.getProperty(K) || '[]'), records = leaveRows(), ignored = ignoredStudents(), now = Date.now();
  const due = records.filter(x => !ignored.has(x.key) && x.type !== '曠課' && x.type !== '公假' && (x.status === '已登記' || x.status === '退回' || x.status === '假卡上傳錯誤') && x.t && !x.cardT && leaveCardDeadline(x, records) > 0 && now > leaveCardDeadline(x, records) && sent.indexOf(x.id) < 0);
  if (!due.length) return;
  const per = Number(CONFIG.LEAVE_LATE_PER) || 0.1, days = Number(CONFIG.LEAVE_LATE_DAYS) || 3;
  botMail(due.map(x => [x.key, '⚠️ 你的請假已超過返校後 ' + days + ' 個上課日，還沒有上傳' + leaveDoc(x) + '！\n' + leaveText(x) + '\n請盡快跑完簽核流程（' + leaveFlow(x) + '），把簽好的' + leaveDoc(x) + '拍照上傳。\n從現在起每多一天扣 ' + per + ' 分，上傳' + leaveDoc(x) + '就停止。\n' + CONFIG.SITE_URL + '#tab=leave'])
    , LEAVE_BOT);
  props.setProperty(K, JSON.stringify(sent.concat(due.map(x => x.id)).slice(-300)));
}
/** 請假逾期扣分：登記滿 LEAVE_LATE_DAYS 天後，每一天（不滿一天算一天）扣 LEAVE_LATE_PER 分，到上傳假卡為止 */
function leaveLatePenalties(rst) {
  const records = leaveRows(), ignored = ignoredStudents(), per = Number(CONFIG.LEAVE_LATE_PER) || 0.1, now = Date.now(), out = [];
  records.forEach(x => {
    if (ignored.has(x.key) || !x.t || x.t < (rst || 0) || x.type === '公假' || x.type === '曠課') return;   // 公假的公差單是選填，不扣分
    // 已取消：導師取消的不扣；同學自己取消的，逾期的部分照算（算到取消那一刻），不能用「取消再重新請假」躲掉扣分
    if (x.status === '已取消' && x.cancelBy !== '本人') return;
    const stop = x.cardT || ((x.status === '已登記' || x.status === '退回' || x.status === '假卡上傳錯誤') ? now : x.status === '已取消' ? x.upd : 0);   // 導師直接確認、沒有假卡的：不扣
    if (!stop) return;
    const deadline = leaveCardDeadline(x, records);
    if (!deadline) return;
    const days = Math.ceil((stop - deadline) / 864e5);
    if (days <= 0) return;
    out.push({ key: x.key, days: days, p: -Math.round(days * per * 100) / 100, t: deadline, text: leaveText(x) + (x.status === '已取消' ? '，本人已取消' : ''), done: !!x.cardT });
  });
  return out;
}
function getLeave(who) {
  try { leaveTick(); } catch (e) { Logger.log('請假逾期提醒失敗：' + e); }
  const records = leaveRows(), ignored = ignoredStudents();
  const all = records.filter(x => !ignored.has(x.key) && x.status !== '已取消')
    .sort((a, b) => (b.from + b.fromP).localeCompare(a.from + a.fromP) || b.t - a.t);
  // 班長、副班長：看得到全班的總表（誰、哪天、假別、進度），但看不到別人的說明和假卡照片
  const monitor = !who.teacher && isMonitor(who.key);
  const rows = who.teacher ? all.map(x => Object.assign(leavePub(x), { parentContact: controlRead('LEAVE_PARENT:' + x.id, { contacted: false }) }))
    : monitor ? all.map(x => (x.key === who.key ? leavePub(x) : Object.assign(leavePub(x), { note: '', cards: [], nCards: x.cards.length, other: true })))
    : all.filter(x => x.key === who.key).map(leavePub);
  rows.forEach(row => { row.cardDue = ['公假','曠課'].includes(row.type) ? 0 : leaveCardDeadline(row, records); });
  return { ok: true, rows: rows, me: who.teacher ? '' : who.key,
    types: LEAVE_TYPES, rules: PropertiesService.getScriptProperties().getProperty('LEAVE_RULES') || '', teacher: !!who.teacher, monitor: monitor };
}
function setLeaveParentContact(who, id, contacted) {
  if (!who.teacher) throw new Error('只有導師可以勾選家長已聯繫');
  if (typeof contacted !== 'boolean') throw new Error('請傳入正確的聯繫狀態');
  withLock(() => {
    const x = leaveRows().find(r => r.id === id && r.status !== '已取消');
    if (!x) throw new Error('找不到這筆請假');
    const previous = controlRead('LEAVE_PARENT:' + id, { contacted: false });
    if (previous.contacted === contacted) return;
    controlSave('LEAVE_PARENT:' + id, { contacted, by: CONFIG.TEACHER_NAME, time: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm') });
    controlAudit(who, '家長聯繫狀態', id, contacted ? '家長已聯繫' : '取消勾選');
  });
  return getLeave(who);
}
function addLeave(who, r) {
  if(r.batch!==undefined && !who.teacher)throw new Error('只有導師可以批次登記不同同學的請假');
  const input=r.batch===undefined?[r]:r.batch;
  if(!Array.isArray(input) || !input.length)throw new Error('請先加入待送出的請假紀錄');
  const students=getStudents().students;
  const entries=input.flatMap((item,index)=>{
    const keys=who.teacher && Array.isArray(item.keys) && item.keys.length?[...new Set(item.keys.map(String))]:[who.teacher?String(item.key||''):who.key];
    return keys.map(key=>{
      try{return {...prepareLeave(key,item,students),parentContact:who.teacher && item.parentContact===true};}
      catch(error){throw new Error('第 '+(index+1)+' 筆 '+key+'：'+error.message);}
    });
  });
  const batchId=who.teacher && typeof r.batchId==='string' && /^[\w-]{1,80}$/.test(r.batchId)?r.batchId:'';
  let repeated=false;
  withLock(()=>{
    const completed=controlRead('LEAVE_BATCH_DONE',[]).filter(x=>x.t>Date.now()-30*864e5);
    if(batchId && completed.some(x=>x.id===batchId)){repeated=true;return;}
    const records=leaveRows(), checked=records.slice();
    entries.forEach((entry,index)=>{
      try{assertLeaveAvailable(checked,entry);}
      catch(error){throw new Error('第 '+(index+1)+' 筆 '+entry.key+'：'+error.message);}
      checked.push({...entry,id:'pending-'+index,status:'已登記'});
    });
    const sheet=leaveSheet(),now=new Date(),by=who.teacher?CONFIG.TEACHER_NAME:who.key;
    const original=sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,HEAD_LEAVE.length).getValues():[];
    const planned=original.map(row=>row.slice()), contacts=new Set();
    let first=planned.length;
    entries.forEach(x=>{
      const previous=records.find(y=>y.key===x.key && y.type===x.type && y.from===x.from && y.to===x.to && x.from===x.to && ['已登記','退回'].includes(y.status) && !y.cardT && !y.cards.length);
      let id;
      if(previous){
        const periods=[...new Set([...leavePeriodsOn(previous,x.from),...leavePeriodsOn(x,x.from)])].sort((a,b)=>a-b);
        const row=planned[previous.row-2];
        id=previous.id;
        row[5]=periods[0];row[7]=periods[periods.length-1];row[16]=JSON.stringify(periods);row[13]=now;
        if(x.note && x.note!==previous.note)row[8]=[previous.note,x.note].filter(Boolean).join('；').slice(0,200);
        Object.assign(previous,{periods,fromP:row[5],toP:row[7],note:row[8]});
        first=Math.min(first,previous.row-2);
      }else{
        id=Utilities.getUuid().slice(0,8);
        planned.push([id,now,x.key,x.type,x.from,x.fromP,x.to,x.toP,x.note,'已登記','','',by,now,'','',x.periods?JSON.stringify(x.periods):'']);
        records.push({...x,id,row:planned.length+1,status:'已登記',cardT:0,cards:[]});
      }
      if(x.parentContact)contacts.add(id);
    });
    // 驗證完成後一次寫入，同批內重疊的紀錄會在寫入前擋下。
    sheet.getRange(first+2,1,planned.length-first,HEAD_LEAVE.length).setValues(planned.slice(first));
    if(batchId)controlSave('LEAVE_BATCH_DONE',completed.concat({id:batchId,t:Date.now()}));
    contacts.forEach(id=>{
      controlSave('LEAVE_PARENT:'+id,{contacted:true,by,time:Utilities.formatDate(now,CONFIG.TIMEZONE,'yyyy/MM/dd HH:mm')});
      controlAudit(who,'家長聯繫狀態',id,'新增請假：家長已聯繫');
    });
  });
  if(!repeated)entries.forEach(entry=>notifyNewLeave(who,entry));
  return getLeave(who);
}

function prepareLeave(key, r, students) {
  if (!students.includes(key)) throw new Error('請選擇仍參與班務的同學');
  const type = String(r.type || '');
  if (LEAVE_TYPES.indexOf(type) < 0) throw new Error('請選擇假別');
  const okDate = s => /^\d{4}\/\d\d\/\d\d$/.test(s);
  const from = String(r.from || ''), to = String(r.to || from);
  const periods = selectedLeavePeriods(r);
  const fromP = periods ? periods[0] : Math.max(0, Math.min(7, Math.trunc(Number(r.fromP) || 0))), toP = periods ? periods[periods.length-1] : Math.max(0, Math.min(7, Math.trunc(Number(r.toP) || 0)));   // 早自習＝0，第 1～7 節（沒有第 8 節）
  if (!okDate(from) || !okDate(to)) throw new Error('請選擇日期');
  assertLeaveSchoolDays(from, to);
  if (to < from || (to === from && toP < fromP)) throw new Error('結束的時間要在開始之後');
  return {key,type,from,fromP,to,toP,periods,note:String(r.note || '').trim().slice(0,200)};
}

function notifyNewLeave(who, x) {
  botMail([[x.key, '📷 請完成請假手續\n' + leaveText(x) + '\n請完成簽核流程（' + leaveFlow(x) + '），再把完成的' + leaveDoc(x) + '拍照上傳 App。' + (x.type==='公假'?'公差單照片為選填。':'') + '\n' + CONFIG.SITE_URL + '#tab=leave']], LEAVE_BOT);
}

function leaveFolder() {
  const root = getRootFolder(), it = root.getFoldersByName('請假卡');
  return it.hasNext() ? it.next() : root.createFolder('請假卡');
}
function leaveCard(who, id, data) {
  const x = leaveRows().find(r => r.id === id);
  if (!x || (!who.teacher && x.key !== who.key)) throw new Error('找不到這筆請假');
  if (x.status === '已確認') throw new Error('這筆已經確認過了');
  if (x.cards.length >= 5) throw new Error('每一筆最多 5 張假卡照片');
  const m = String(data || '').match(/^data:image\/(jpeg|png);base64,(.+)$/);
  if (!m) throw new Error('假卡要是照片');
  const bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 700000) throw new Error('照片太大了');
  const fid = leaveFolder().createFile(Utilities.newBlob(bytes, 'image/' + m[1], '請假卡_' + x.from.replace(/\//g, '') + '_' + x.key + '_' + x.type + '_' + (x.cards.length + 1) + (m[1] === 'png' ? '.png' : '.jpg'))).getId();
  withLock(() => {
    const sh = leaveSheet();
    const cur = String(sh.getRange(x.row, 11).getValue() || '').split(',').filter(String);
    sh.getRange(x.row, 10, 1, 2).setValues([['已上傳假卡', cur.concat([fid]).join(',')]]);
    sh.getRange(x.row, 14).setValue(new Date());
    if (!sh.getRange(1, 15).getValue()) sh.getRange(1, 15).setValue(HEAD_LEAVE[14]).setFontWeight('bold').setBackground('#ede7fb');   // 舊的工作表補上欄位名稱
    if (!x.cardT) sh.getRange(x.row, 15).setValue(new Date()).setNumberFormat('yyyy/mm/dd hh:mm');
  });
  return getLeave(who);
}
function getLeaveCard(who, fid) {
  fid = String(fid || '');
  const x = leaveRows().find(r => r.cards.indexOf(fid) >= 0);
  if (!x || (!who.teacher && x.key !== who.key)) throw new Error('找不到這張假卡');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, d: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}
/** 刪除一張假卡（只是從這筆請假拿掉，雲端硬碟「請假卡」資料夾裡的檔案保留）：同學在導師確認前可以刪自己的；導師隨時可以刪 */
function delLeaveCard(who, id, fid) {
  const x = leaveRows().find(r => r.id === id);
  if (!x || (!who.teacher && x.key !== who.key)) throw new Error('找不到這筆請假');
  if (!who.teacher && x.status === '已確認') throw new Error('導師已經確認了，要修改請直接跟導師說');
  if (x.cards.indexOf(fid) < 0) throw new Error('找不到這張假卡');
  withLock(() => {
    const sh = leaveSheet();
    const left = String(sh.getRange(x.row, 11).getValue() || '').split(',').filter(c => c && c !== fid);
    sh.getRange(x.row, 11).setValue(left.join(','));
    if (!left.length && x.status === '已上傳假卡') sh.getRange(x.row, 10).setValue('已登記');   // 全部刪掉：回到還沒交假卡
    sh.getRange(x.row, 14).setValue(new Date());
  });
  // 同學刪掉假卡：通知導師
  const n = x.cards.length - 1;
  return getLeave(who);
}
/** 導師：確認（已確認）或退回（寫原因）；同學會收到飛鴿傳書 */
function setLeaveStatus(who, id, status, reply, quiet) {
  if (!who.teacher) throw new Error('只有導師可以確認請假');
  if (['已確認', '退回', '假卡上傳錯誤'].indexOf(status) < 0) throw new Error('狀態不對');
  reply = String(reply || '').trim().slice(0, 200);
  const x = leaveRows().find(r => r.id === id);
  if (!x) throw new Error('找不到這筆請假');
  withLock(() => {
    const fresh = leaveRows().find(r => r.id === id);
    if (status === '假卡上傳錯誤') {
      if (fresh.status === '假卡上傳錯誤') return;
      if (!fresh.cardT || !fresh.cards.length) throw new Error('沒有新的假卡可標示錯誤');
      const ps = pointsSheet(), penaltyId = 'BAD-CARD-' + id + '-' + fresh.cardT;
      const vals = ps.getLastRow() > 1 ? ps.getRange(2, 1, ps.getLastRow() - 1, HEAD_POINTS.length).getValues() : [];
      if (!vals.some(r => String(r[7]) === penaltyId)) ps.appendRow([new Date(), x.key, -0.3, '請假', '假卡上傳錯誤（另扣 0.3 分）', CONFIG.TEACHER_NAME, new Date(), penaltyId]);
      leaveSheet().getRange(x.row, 15).clearContent();
    }
    const sh = leaveSheet(); sh.getRange(x.row, 10).setValue(status); sh.getRange(x.row, 12).setValue(reply); sh.getRange(x.row, 14).setValue(new Date()); });
  botMail([[x.key, (status === '已確認' ? '✅ 導師已經確認你的請假\n' : status === '假卡上傳錯誤' ? '❌ 假卡上傳錯誤：另扣 0.3 分，原上傳不算完成；補算返校後三個上課日以後的逾期扣分，並持續扣到重新上傳正確假卡。\n' : '↩ 導師退回了你的請假，請依說明處理後再上傳\n') + leaveText(x) + (reply ? '\n導師說明：' + reply : '') + '\n' + CONFIG.SITE_URL + '#tab=leave']], LEAVE_BOT);
  return quiet ? null : getLeave(who);
}
/** 導師發飛鴿傳書提醒同學：跑完簽核後上傳假卡照片 */
function remindLeaveCard(who, id) {
  if (!who.teacher) throw new Error('只有導師可以發提醒');
  const x = leaveRows().find(r => r.id === id);
  if (!x) throw new Error('找不到這筆請假');
  if (x.status === '已確認') throw new Error('這筆請假已經確認了');
  botMail([[x.key, '📷 導師提醒你：' + leaveDoc(x) + '要跑完簽核流程（' + leaveFlow(x) + '），全部簽完之後，把簽好的' + leaveDoc(x) + '拍照上傳到 App。\n' + leaveText(x) + '\n' + CONFIG.SITE_URL + '#tab=leave']], LEAVE_BOT);
  return { ok: true };
}
/** 修改請假（假別、日期、節次、說明）：同學在導師確認前可以改自己的；導師隨時可以改（會通知同學） */
function editLeave(who, id, r) {
  const x = leaveRows().find(y => y.id === id);
  if (x?.type === '曠課' && !who.teacher) throw new Error('只有導師可以更改曠課假別');
  if (!x || (!who.teacher && x.key !== who.key)) throw new Error('找不到這筆請假');
  if (!who.teacher && x.status === '已確認') throw new Error('導師已經確認了，要修改請直接跟導師說');
  const type = String(r.type || '');
  if (LEAVE_TYPES.indexOf(type) < 0) throw new Error('請選擇假別');
  const okDate = s => /^\d{4}\/\d\d\/\d\d$/.test(s);
  const from = String(r.from || ''), to = String(r.to || from);
  const periods = selectedLeavePeriods(r);
  const fromP = periods ? periods[0] : Math.max(0, Math.min(7, Math.trunc(Number(r.fromP) || 0))), toP = periods ? periods[periods.length-1] : Math.max(0, Math.min(7, Math.trunc(Number(r.toP) || 0)));
  if (!okDate(from) || !okDate(to)) throw new Error('請選擇日期');
  assertLeaveSchoolDays(from, to);
  if (to < from || (to === from && toP < fromP)) throw new Error('結束的時間要在開始之後');
  const note = String(r.note || '').trim().slice(0, 200);
  withLock(() => {
    const sh = leaveSheet();
    const records = leaveRows(), current = records.find(y => y.id === id);
    if (!current || current.status === '已取消' || (!who.teacher && (current.type === '曠課' || current.status === '已確認'))) throw new Error('這筆紀錄已變更，請重新讀取');
    assertLeaveAvailable(records, {key:x.key,from,to,fromP,toP,periods}, id);
    if (current.type === '曠課') {
      sh.getRange(x.row, 4, 1, 9).setValues([[type,from,fromP,to,toP,note,'已登記','','']]);
      controlAudit(who, '曠課改為請假', x.key, type + ' ' + from + ' ～ ' + to);
    } else sh.getRange(x.row, 4, 1, 6).setValues([[type, from, fromP, to, toP, note]]);
    sh.getRange(x.row, 17).setValue(periods ? JSON.stringify(periods) : '');
    sh.getRange(x.row, 14).setValue(new Date());
  });
  const y = { type, from, fromP, to, toP, periods };
  if (who.teacher) botMail([[x.key, '✏️ 導師修改了你的請假\n' + leaveText(y) + '\n' + CONFIG.SITE_URL + '#tab=leave']], LEAVE_BOT);
  return getLeave(who);
}
function cancelLeave(who, id, quiet) {
  const x = leaveRows().find(r => r.id === id);
  const absenceManager = x && x.type === '曠課' && canControl(who);
  if (!x || (!who.teacher && !absenceManager && x.key !== who.key)) throw new Error('找不到這筆請假');
  if (!who.teacher && !absenceManager && x.status === '已確認') throw new Error('導師已經確認了，要取消請直接跟導師說');
  withLock(() => {
    const sh = leaveSheet();
    sh.getRange(x.row, 10).setValue('已取消'); sh.getRange(x.row, 14).setValue(new Date());
    if (sh.getRange(1, 16).getValue() !== '取消人') sh.getRange(1, 16).setValue('取消人').setFontWeight('bold');
    sh.getRange(x.row, 16).setValue(who.teacher ? '導師' : absenceManager ? who.key : '本人');
  });
  // 同學自己取消：通知導師（導師幫同學取消：通知同學）
  if (who.teacher) botMail([[x.key, '🗑 導師取消了你的請假\n' + leaveText(x) + '\n' + CONFIG.SITE_URL + '#tab=leave']], LEAVE_BOT);
  return quiet ? null : getLeave(who);
}
function setLeaveRules(who, text) {
  if (!who.teacher) throw new Error('只有導師可以編輯請假規則');
  PropertiesService.getScriptProperties().setProperty('LEAVE_RULES', String(text || '').slice(0, 5000));
  return getLeave(who);
}

// ════════ 📈 投資競賽：每人 1,000 枚投資幣（不歸零）、每月一季排名，連動真實台股收盤價 ════════
// 規則在最下方的 InvestEngine（和網頁 js/invest-engine.js 同一份）。
// 股價：Yahoo 奇摩股市資料（含除息），抓不到時改用證交所；每天下午 2 點以後有人打開 App 就會更新。
const SHEET_TRADE = '投資交易';
const HEAD_TRADE = ['下單時間', '季', '同學', '買賣', '代號', '投資幣', '單位', '理由（投資日記）', '狀態', '成交日', '成交價', '成交單位', '手續費', '交易稅', '淨額', '編號'];
const SHEET_PRICE = '投資股價';
const HEAD_PRICE = ['日期', '代號', '收盤價', '現金股利'];
const SHEET_INVRES = '投資排行';
const HEAD_INVRES = ['季', '名次', '同學', '報酬率', '總值', '獎項', '商店點數', '發放時間'];
const INVEST_BOT = '📈 投資競賽';

const hmNow = () => Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'HH:mm');
/** 代號欄位被試算表當成數字（0050 → 50）時還原 */
function normCode(v) {
  const s = String(v).trim();
  const hit = InvestEngine.STOCKS.find(x => x.code === s || (/^\d+$/.test(s) && Number(x.code) === Number(s) && /^\d+$/.test(x.code)));
  return hit ? hit.code : s;
}
const normSeason = v => (v instanceof Date ? Utilities.formatDate(v, CONFIG.TIMEZONE, 'yyyy/MM') : String(v).trim().replace(/^'/, ''));
function textSheet(name, head, cols) {
  const ss = getSS(), fresh = !ss.getSheetByName(name), sh = getSheet(name, head);
  if (fresh) cols.forEach(c => sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'));
  return sh;
}
const tradeSheet = () => textSheet(SHEET_TRADE, HEAD_TRADE, [2, 5]);
const priceSheet = () => textSheet(SHEET_PRICE, HEAD_PRICE, [1, 2]);

function investPrices() {
  const sh = priceSheet(), n = sh.getLastRow() - 1, P = {};
  InvestEngine.STOCKS.forEach(s => { P[s.code] = {}; });
  if (n > 0) sh.getRange(2, 1, n, 4).getValues().forEach(r => {
    const d = r[0] instanceof Date ? ymd(r[0]) : String(r[0]).trim(), c = normCode(r[1]);
    if (P[c] && /^\d{4}\/\d\d\/\d\d$/.test(d)) P[c][d] = { c: Number(r[2]) || 0, div: Number(r[3]) || 0 };
  });
  return P;
}
/** 從 Yahoo 抓最近 3 個月的收盤價和除息；失敗的那一檔改用證交所（沒有除息資料） */
function fetchInvestPrices() {
  const today = ymd(new Date()), early = hmNow() < '14:00';   // 收盤前的「今天」還不是收盤價，先不要
  const res = UrlFetchApp.fetchAll(InvestEngine.STOCKS.map(s => ({
    url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s.code) + '.TW?range=3mo&interval=1d&events=div', muteHttpExceptions: true,
  })));
  const got = {};
  res.forEach((r, i) => {
    const code = InvestEngine.STOCKS[i].code, m = {};
    try {
      const j = JSON.parse(r.getContentText()).chart.result[0];
      const ts = j.timestamp || [], cl = (j.indicators.quote[0] || {}).close || [];
      ts.forEach((t, k) => { if (cl[k] > 0) m[ymd(new Date(t * 1000))] = { c: Math.round(cl[k] * 100) / 100, div: 0 }; });
      const dv = (j.events && j.events.dividends) || {};
      Object.keys(dv).forEach(k => { const d = ymd(new Date(dv[k].date * 1000)); if (m[d]) m[d].div = Number(dv[k].amount) || 0; });
      if (!Object.keys(m).length) throw new Error('沒有資料');
    } catch (e) { Object.assign(m, twsePrices(code)); }
    if (early) delete m[today];
    got[code] = m;
  });
  return got;
}
function twsePrices(code) {
  const m = {};
  [1, 0].forEach(back => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - back);
    const url = 'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=' + Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyyMM') + '01&stockNo=' + code + '&response=json';
    try {
      const j = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText());
      (j.data || []).forEach(r => {
        const a = String(r[0]).split('/'), c = Number(String(r[6]).replace(/,/g, ''));
        if (a.length === 3 && c > 0) m[(Number(a[0]) + 1911) + '/' + a[1] + '/' + a[2]] = { c: c, div: 0 };
      });
    } catch (e) { /* 這個月抓不到就算了 */ }
  });
  return m;
}
/** 需要時更新股價（每天下午 2 點後第一次、或超過 6 小時沒更新），然後結算已經結束的季 */
function investTick() {
  const props = PropertiesService.getScriptProperties();
  const need = () => {
    const last = Number(props.getProperty('INV_FETCH') || 0), now = new Date();
    if (!last || now - last > 6 * 3600e3) return true;
    const l = new Date(last);
    return hmNow() >= '14:00' && (ymd(l) < ymd(now) || Utilities.formatDate(l, CONFIG.TIMEZONE, 'HH:mm') < '14:00');
  };
  if (need()) {
    withLock(() => {
      if (!need()) return;
      try {
        const got = fetchInvestPrices(), P = investPrices();
        Object.keys(got).forEach(c => Object.keys(got[c]).forEach(d => {
          const old = P[c][d];
          P[c][d] = { c: got[c][d].c, div: got[c][d].div || (old && old.div) || 0 };
        }));
        const rows = [];
        Object.keys(P).forEach(c => Object.keys(P[c]).forEach(d => rows.push([d, c, P[c][d].c, P[c][d].div || ''])));
        rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1));
        const sh = priceSheet();
        if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 4).clearContent();
        if (rows.length) sh.getRange(2, 1, rows.length, 4).setValues(rows);
        props.setProperty('INV_FETCH', String(Date.now()));
      } catch (e) {
        Logger.log('股價更新失敗：' + e);
        props.setProperty('INV_FETCH', String(Date.now() - 5 * 3600e3)); // 一小時後再試
      }
    });
  }
  investSettle();
}

function tradeRows() {
  const sh = tradeSheet(), n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  return sh.getRange(2, 1, n, HEAD_TRADE.length).getValues().map((r, i) => {
    const t = r[0] instanceof Date ? r[0] : new Date(r[0]);
    return {
      row: i + 2, t: t.getTime(), ymd: ymd(t), hm: Utilities.formatDate(t, CONFIG.TIMEZONE, 'HH:mm'), time: Utilities.formatDate(t, CONFIG.TIMEZONE, 'MM/dd HH:mm'),
      season: normSeason(r[1]), who: String(r[2]).trim(), side: String(r[3]).trim(), code: normCode(r[4]),
      amount: Number(r[5]) || 0, units: Number(r[6]) || 0, reason: String(r[7]), status: String(r[8]).trim(), id: String(r[15]).trim(),
    };
  }).filter(t => t.id && !isNaN(t.t));
}
/** 學生依原生效日、導師自 2026/12/14 起每週一補充；不改寫導師舊交易的資金。 */
function investBook(trades, prices, days, key) {
  const grants = InvestEngine.weeklyGrants(ymd(new Date())).filter(g => key !== CONFIG.TEACHER_NAME || g.d >= '2026/12/14');
  return InvestEngine.book(trades, prices, days, grants);
}
/** 每個人從第一次下單到現在的帳本（不分季、不歸零） */
function investBooks(P, days, trades) {
  const by = {}, books = {};
  trades.forEach(t => { (by[t.who] = by[t.who] || []).push(t); });
  Object.keys(by).forEach(k => { books[k] = investBook(by[k], P, days, k); });
  return { by: by, books: books };
}
/** 把算出來的成交結果寫回「投資交易」（給導師看） */
function syncFills(by, books) {
  const sh = tradeSheet(), ups = [];
  Object.keys(by).forEach(k => by[k].forEach(t => {
    if (/^已取消/.test(t.status)) return;
    const f = books[k].fills[t.id];
    let row = null;
    if (f && f.fail) row = ['已取消（' + f.fail + '）', f.d, '', '', '', '', ''];
    else if (f) row = ['已成交', f.d, f.price, f.units, f.fee, f.tax, f.net];
    if (row && t.status !== row[0]) ups.push([t.row, row]);
  }));
  if (!ups.length) return;
  withLock(() => ups.forEach(u => sh.getRange(u[0], 9, 1, 7).setValues([u[1]])));
}
/** 某一季的排名（導師也一起排名，不領獎、不佔同學的得獎名額） */
function standingsOf(books, season) {
  const list = Object.keys(books).map(k => Object.assign({ key: k, noPrize: k === CONFIG.TEACHER_NAME }, InvestEngine.seasonStats(books[k], season)))
    .filter(x => x.active);
  return InvestEngine.standings(list);
}
/** 這一季結束了嗎？（最後一個平日已經有收盤價，或已經進入下個月而且之後更新過股價） */
function investFinal(season, days) {
  const lw = InvestEngine.lastWeekday(season);
  if (days.some(d => d.slice(0, 7) > season) || days.indexOf(lw) >= 0) return true;
  const last = Number(PropertiesService.getScriptProperties().getProperty('INV_FETCH') || 0);
  return ymd(new Date()) > lw && last > 0 && ymd(new Date(last)) > lw;
}
function investSettle() {
  const props = PropertiesService.getScriptProperties();
  const doneList = () => JSON.parse(props.getProperty('INV_DONE') || '[]');
  const trades = tradeRows();
  if (!trades.length) return;
  // 從第一筆交易的那一季到這個月，每一季都要結算（有人整季都沒交易也照樣算，投資組合不歸零）
  const cur = ymd(new Date()).slice(0, 7), seasons = [];
  for (let s = trades.map(t => t.season).sort()[0]; s <= cur; s = InvestEngine.nextSeason(s)) if (doneList().indexOf(s) < 0) seasons.push(s);
  if (!seasons.length) return;
  const P = investPrices(), days = InvestEngine.tradingDays(P);
  let R = null;
  seasons.forEach(season => {
    if (!investFinal(season, days)) return;
    R = R || investBooks(P, days, trades);
    syncFills(R.by, R.books);
    withLock(() => {
      if (doneList().indexOf(season) >= 0) return;
      const st = standingsOf(R.books, season), now = new Date(), rows = [], mails = [], RU = InvestEngine.RULES;
      st.list.forEach(x => {
        const pts = x.noPrize ? 0 : x.prize + (x.steady ? RU.STEADY : 0) + (x.eligible ? RU.JOIN : 0);
        const award = [x.prize ? '第 ' + x.rank + ' 名' : '', x.steady ? '穩健獎' : '', x.eligible ? '參與獎' : ''].filter(String).join('、');
        rows.push([season, x.rank || '', x.key, Math.round(x.ret * 1e6) / 1e6, x.value, x.noPrize ? '導師（不領獎）' : award || '（還沒有成交紀錄）', pts, now]);
        if (pts) mails.push([x.key, '📈 ' + season + ' 投資競賽結算囉！\n這一季的報酬率：' + (x.ret * 100).toFixed(2) + '%' + (x.rank ? '（第 ' + x.rank + ' 名）' : '') +
          '\n累計報酬率：' + (x.total * 100).toFixed(2) + '%\n獲得：' + award + '，共 ' + pts + ' 點商店點數，已經放進你的商店點數。\n\n投資組合不會歸零，會繼續延續到下一季，長期投資加油！']);
      });
      if (rows.length) {
        const sh = getSheet(SHEET_INVRES, HEAD_INVRES);
        sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEAD_INVRES.length).setValues(rows.map(r => ["'" + r[0]].concat(r.slice(1))));
      }
      botMail(mails, INVEST_BOT);
      props.setProperty('INV_DONE', JSON.stringify(doneList().concat([season]).slice(-36)));
      _invRes = null;
    });
  });
}
let _invRes = null;
function invResRows() {
  if (_invRes) return _invRes;
  const sh = getSS().getSheetByName(SHEET_INVRES);
  if (!sh || sh.getLastRow() < 2) return (_invRes = []);
  return (_invRes = sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_INVRES.length).getValues().map(r => ({
    season: normSeason(r[0]), rank: Number(r[1]) || null, key: String(r[2]).trim(), ret: Number(r[3]) || 0, value: Number(r[4]) || 0,
    award: String(r[5]), points: Number(r[6]) || 0, t: r[7] instanceof Date ? r[7].getTime() : 0,
  })));
}
/** 投資競賽得到的商店點數（算進 coinsOf 的收入） */
function investAwardsFor(key) {
  return invResRows().filter(r => r.key === key && r.points > 0).map(r => ({ date: new Date(r.t), points: r.points, season: r.season }));
}
const prevSeason = s => { const a = s.split('/'); const d = new Date(+a[0], +a[1] - 2, 1); return d.getFullYear() + '/' + ('0' + (d.getMonth() + 1)).slice(-2); };
const pubCode = key => (key === CONFIG.TEACHER_NAME ? CONFIG.TEACHER_NAME : faceCode(key));
const pubRow = (x, key) => ({ rank: x.rank, code: pubCode(key), ret: x.ret, value: x.value, prize: x.prize || x.points || 0 });
/** 教室後方的公告：月底最後一個平日～下個月 7 號顯示前十名＋穩健獎（只有座號） */
function investBoard(forceSeason, R) {
  const today = ymd(new Date()), cur = today.slice(0, 7);
  let season = forceSeason || '';
  if (!season) {
    if (today >= InvestEngine.lastWeekday(cur)) season = cur;
    else if (Number(today.slice(8)) <= 7) season = prevSeason(cur);
    else return null;
  }
  const res = invResRows().filter(r => r.season === season);
  if (res.length) {
    // 前十名（導師在裡面時，同學的得獎名額往後補）
    const top = res.filter(r => r.rank && (r.rank <= 10 || r.points > 1)).sort((a, b) => a.rank - b.rank).map(r => ({ rank: r.rank, code: pubCode(r.key), ret: r.ret, value: r.value }));
    const s = res.find(r => /穩健獎/.test(r.award));
    return { season: season, final: true, top: top, steady: s ? { code: faceCode(s.key), ret: s.ret, value: s.value } : null };
  }
  if (forceSeason) return null;
  if (!R) { const P = investPrices(); R = investBooks(P, InvestEngine.tradingDays(P), tradeRows()); }
  if (!Object.keys(R.books).length) return null;
  const st = standingsOf(R.books, season);
  return {
    season: season, final: false,
    top: st.list.filter(x => x.rank && (x.rank <= 10 || x.prize)).map(x => pubRow(x, x.key)),
    steady: st.steady ? { code: faceCode(st.steady.key), ret: st.steady.ret, value: st.steady.value } : null,
  };
}
/** 前三名同學的座位放一次鞭炮（結算後 7 天內，每支手機放一次；導師不算，並列的都放） */
function investFireworks() {
  const since = Date.now() - 7 * 86400e3;
  const stu = invResRows().filter(r => r.rank && r.t >= since && r.key !== CONFIG.TEACHER_NAME).sort((a, b) => a.season < b.season ? -1 : a.season > b.season ? 1 : a.rank - b.rank);
  const out = [];
  let season = '', n = 0, pr = 0, lastRank = 0;
  stu.forEach(r => {
    if (r.season !== season) { season = r.season; n = 0; pr = 0; lastRank = 0; }
    n++;
    if (r.rank !== lastRank) { pr = n; lastRank = r.rank; }
    if (pr <= 3) out.push({
      id: 'inv-' + r.season + '-' + faceCode(r.key), by: INVEST_BOT, to: r.key, time: Utilities.formatDate(new Date(r.t), CONFIG.TIMEZONE, 'MM/dd HH:mm'),
      label: '🧨 ' + Number(r.season.slice(5)) + ' 月投資競賽第 ' + r.rank + ' 名！', kind: 'firecracker',
    });
  });
  return out;
}
function investState(who) {
  investTick();
  const P = investPrices(), days = InvestEngine.tradingDays(P), trades = tradeRows();
  const today = ymd(new Date()), hm = hmNow(), next = InvestEngine.orderDay(today, hm), season = today.slice(0, 7);
  const R = investBooks(P, days, trades);
  syncFills(R.by, R.books);
  const me = who.key, b = R.books[me] || investBook([], P, days, me), ms = InvestEngine.seasonStats(b, season);
  const mine = (R.by[me] || []).slice().sort((x, y) => y.t - x.t).map(t => {
    const f = b.fills[t.id];
    return { id: t.id, time: t.time, side: t.side, code: t.code, amount: t.amount, units: t.units, reason: t.reason,
      status: /^已取消/.test(t.status) ? t.status : f ? (f.fail ? '已取消（' + f.fail + '）' : '已成交') : '待成交', fill: f && !f.fail ? f : null };
  });
  const st = standingsOf(R.books, season);
  // 投資組合（排行榜點名字看）：現金＋每檔持股的市值與成本
  const pf = k => { const bk = R.books[k]; return bk ? { cash: bk.cash, hold: bk.holdings.map(h => ({ c: h.code, u: h.units, v: h.value, k: h.cost })) } : null; };
  const pub = x => ({ pf: pf(x.key), code: pubCode(x.key), name: who.teacher ? x.key : '', me: x.key === me, ret: x.ret, total: x.total, value: x.value, rank: x.rank, eligible: x.eligible, diary: x.diary, prize: x.prize, steady: x.steady, teacher: !!x.noPrize });
  // 累計排行（長期投資）：從開始到現在的報酬率
  const total = Object.keys(R.books).filter(k => R.books[k].diary > 0).map(k => ({ key: k, t: R.books[k].total, v: R.books[k].value }))
    .sort((a, c) => c.t - a.t).map(x => ({ pf: pf(x.key), code: pubCode(x.key), name: who.teacher ? x.key : '', me: x.key === me, total: x.t, value: x.v, teacher: x.key === CONFIG.TEACHER_NAME }));
  const stocks = InvestEngine.STOCKS.map(s => {
    const ds = Object.keys(P[s.code]).filter(d => P[s.code][d].c > 0).sort(), l = ds.length;
    return Object.assign({}, s, { date: ds[l - 1] || '', close: l ? P[s.code][ds[l - 1]].c : 0, prev: l > 1 ? P[s.code][ds[l - 2]].c : 0,
      hist: ds.slice(-40).map(d => [d, P[s.code][d].c]), divs: ds.filter(d => P[s.code][d].div > 0).slice(-2).map(d => [d, P[s.code][d].div]) });
  });
  const pendSell = {};
  mine.filter(t => t.status === '待成交' && t.side === '賣').forEach(t => { pendSell[t.code] = (pendSell[t.code] || 0) + t.units; });
  const sellable = {};
  b.holdings.forEach(h => { sellable[h.code] = InvestEngine.sellable(b, h.code, days, next, pendSell[h.code]); });
  const past = invResRows().map(r => r.season).filter((s, i, a) => a.indexOf(s) === i).sort().reverse().slice(0, 6)
    .map(s => Object.assign({ mine: invResRows().find(r => r.season === s && r.key === me) || null }, investBoard(s)));
  return {
    ok: true, season: season, next: next, today: today, hm: hm, final: investFinal(season, days), rules: InvestEngine.RULES, stocks: stocks,
    me: { cash: b.cash, avail: b.avail, value: b.value, total: b.total, ret: ms.ret, start: ms.start, diary: b.diary, eligible: b.eligible, holdings: b.holdings, divs: b.divs,
      snaps: b.snaps.slice(-60), sellable: sellable, joined: b.diary > 0 || b.pending.length > 0 },
    trades: mine, teacher: !!who.teacher, standings: st.list.map(pub), total: total,
    board: investBoard('', R), past: past, fetched: Number(PropertiesService.getScriptProperties().getProperty('INV_FETCH') || 0),
  };
}
function investOrder(who, o) {
  const side = o.side === '賣' ? '賣' : '買', code = normCode(o.code);
  if (!InvestEngine.STOCKS.some(s => s.code === code)) throw new Error('沒有這檔股票');
  const reason = String(o.reason || '').trim().slice(0, 200);
  if (reason.length < 4) throw new Error('請寫下為什麼要' + side + '（投資日記，至少 4 個字）');
  withLock(() => {
    const now = new Date(), today = ymd(now), next = InvestEngine.orderDay(today, hmNow());
    const P = investPrices(), days = InvestEngine.tradingDays(P);
    const mine = tradeRows().filter(t => t.who === who.key);
    const b = investBook(mine, P, days, who.key);
    let amount = '', units = '';
    if (side === '買') {
      amount = Math.floor(Number(o.amount) * 100) / 100;
      if (!(amount >= 1)) throw new Error('至少要投入 1 枚投資幣');
      if (amount > b.avail + 1e-9) throw new Error('投資幣不夠（現在可用 ' + b.avail + ' 枚）');
    } else {
      units = Math.floor(Number(o.units) * 1e6) / 1e6;
      if (!(units > 0)) throw new Error('請輸入要賣的單位');
      const pend = mine.filter(t => b.pending.indexOf(t.id) >= 0 && t.side === '賣' && t.code === code).reduce((s, t) => s + t.units, 0);
      const can = InvestEngine.sellable(b, code, days, next, pend);
      if (units > can + 1e-6) throw new Error(can > 0 ? '最多只能賣 ' + can + ' 單位（買進滿 ' + InvestEngine.RULES.HOLD + ' 個交易日的部分）' : '這檔還沒有滿 ' + InvestEngine.RULES.HOLD + ' 個交易日的持股，還不能賣');
    }
    const sh = tradeSheet(), id = Utilities.getUuid().slice(0, 8);
    sh.getRange(sh.getLastRow() + 1, 1, 1, HEAD_TRADE.length).setValues([[now, InvestEngine.seasonOf(next), who.key, side, code, amount, units, reason, '待成交', '', '', '', '', '', '', id]]);
  });
  return investState(who);
}
function investCancel(who, id) {
  withLock(() => {
    const all = tradeRows(), t = all.find(x => x.id === id);
    if (!t || t.who !== who.key) throw new Error('找不到這筆委託');
    const P = investPrices(), days = InvestEngine.tradingDays(P);
    const b = investBook(all.filter(x => x.who === who.key), P, days, who.key);
    if (b.pending.indexOf(id) < 0) throw new Error('這筆已經成交（或取消）了，不能取消');
    tradeSheet().getRange(t.row, 9).setValue('已取消');
  });
  return investState(who);
}

/* ── 選位引擎 ───────────────────────────────────────────────
 * 這一段和 gas/Code.gs 最下方的 SelEngine 是同一份程式，修改時兩邊要一起改。
 * （網頁的測試模式在手機上模擬；正式選位由 Google Apps Script 執行）
 *
 * 規則：
 *   1. 依段考名次排出順序（order）。
 *   2. 輪到某位同學時，如果他預選的志願還有空位，立刻自動分配第一個還空著的志願。
 *   3. 沒有志願（或志願都被選走）就等他自己點，限時 perTurn 秒。
 *   4. 超過時間：第一次移到最後面，第二次由系統隨機分配。
 * 狀態 status：idle 沒有選位 → ready 可預選志願 → open 選位中 ⇄ paused 暫停 → done 結束
 */
var SelEngine = (function () {
  function taken(S) {
    var t = {};
    Object.keys(S.picks).forEach(function (k) { t[S.picks[k]] = k; });
    return t;
  }
  function isFree(S, seat, t) { return S.seats.indexOf(seat) >= 0 && S.blocked.indexOf(seat) < 0 && !t[seat]; }
  function freeSeats(S) { var t = taken(S); return S.seats.filter(function (x) { return isFree(S, x, t); }); }
  function setWaiting(S, k, now) {
    if (S.waiting === k) return;
    S.waiting = k;
    S.turnAt = now;
    S.deadline = S.perTurn > 0 ? now + S.perTurn * 1000 : 0;
  }
  function moveToEnd(S, i) { var k = S.order.splice(i, 1)[0]; S.order.push(k); }

  function create(o) {
    return {
      v: o.v || 0, status: 'ready', source: o.source || '', loadedAt: o.now,
      seats: o.seats, perTurn: o.perTurn, maxWishes: o.maxWishes,
      order: o.order, ranks: o.ranks || {}, noRank: o.noRank || [], noId: o.noId || [],
      picks: {}, how: {}, wishes: {}, blocked: (o.blocked || []).filter(function (x) { return o.seats.indexOf(x) >= 0; }),
      deferred: {}, turn: 0, waiting: '', turnAt: 0, deadline: 0, remain: 0, applied: false,
    };
  }

  // 往下處理：已有座位的跳過、有志願的自動分配，直到需要等某位同學自己選
  function advance(S, now) {
    if (S.status !== 'open') return;
    var t = taken(S);
    while (S.turn < S.order.length) {
      var k = S.order[S.turn];
      if (S.picks[k]) { S.turn++; continue; }
      var ws = S.wishes[k] || [], w = '';
      for (var i = 0; i < ws.length; i++) if (isFree(S, ws[i], t)) { w = ws[i]; break; }
      if (w) { S.picks[k] = w; S.how[k] = 'wish'; t[w] = k; S.turn++; continue; }
      if (!S.seats.some(function (x) { return isFree(S, x, t); })) break; // 沒有空位了
      setWaiting(S, k, now);
      return;
    }
    S.status = 'done'; S.waiting = ''; S.deadline = 0;
  }

  // 時間到：第一次移到最後，第二次隨機分配
  function tick(S, now) {
    if (S.status !== 'open' || !S.deadline || now < S.deadline) return false;
    var k = S.order[S.turn];
    if (!S.deferred[k]) {
      S.deferred[k] = 1;
      moveToEnd(S, S.turn);
    } else {
      var f = freeSeats(S);
      if (f.length) { S.picks[k] = f[Math.floor(Math.random() * f.length)]; S.how[k] = 'auto'; }
      S.turn++;
    }
    S.waiting = '';
    advance(S, now);
    return true;
  }

  function pick(S, k, seat, now) {
    if (S.status !== 'open') throw new Error(S.status === 'paused' ? '選位暫停中，請稍候' : '現在不能選位');
    if (S.picks[k]) throw new Error('你已經有座位了');
    if (S.waiting !== k) throw new Error('還沒輪到你');
    if (!isFree(S, seat, taken(S))) throw new Error('這個座位已經被選走了');
    S.picks[k] = seat; S.how[k] = 'self';
    S.turn++; S.waiting = '';
    advance(S, now);
  }

  function setWishes(S, k, list) {
    if (['ready', 'open', 'paused'].indexOf(S.status) < 0) throw new Error('現在不能填志願');
    if (S.order.indexOf(k) < 0) throw new Error('你不在這次的選位名單中');
    if (S.picks[k]) throw new Error('你已經有座位了');
    var out = [];
    (list || []).forEach(function (x) {
      x = String(x);
      if (out.length < S.maxWishes && S.seats.indexOf(x) >= 0 && S.blocked.indexOf(x) < 0 && out.indexOf(x) < 0) out.push(x);
    });
    S.wishes[k] = out;
  }

  // 老師指定座位（seat 空白＝取消這位同學的座位，選位中會讓他馬上重選）
  function assign(S, k, seat, now) {
    if (S.order.indexOf(k) < 0) throw new Error('名單中沒有這位同學');
    if (seat) {
      var t = taken(S);
      if (S.seats.indexOf(seat) < 0) throw new Error('沒有這個座位');
      if (t[seat] && t[seat] !== k) throw new Error('這個座位已經有人了');
      S.blocked = S.blocked.filter(function (x) { return x !== seat; });
      S.picks[k] = seat; S.how[k] = 'teacher';
      if (S.waiting === k) { S.turn++; S.waiting = ''; }
    } else {
      delete S.picks[k]; delete S.how[k];
      var i = S.order.indexOf(k);
      if ((S.status === 'open' || S.status === 'paused') && i < S.turn) {
        S.order.splice(i, 1); S.turn--;
        S.order.splice(S.turn, 0, k);
        S.waiting = '';
        S.remain = S.perTurn * 1000;
      }
    }
    advance(S, now);
  }

  // 座位「不開放」切換
  function block(S, seat) {
    if (S.seats.indexOf(seat) < 0) return;
    if (taken(S)[seat]) throw new Error('這個座位已經有人了');
    var i = S.blocked.indexOf(seat);
    if (i >= 0) { S.blocked.splice(i, 1); return; }
    S.blocked.push(seat);
    Object.keys(S.wishes).forEach(function (k) { S.wishes[k] = S.wishes[k].filter(function (x) { return x !== seat; }); });
  }

  function command(S, c, now) {
    if (c === 'open') {
      if (S.status !== 'ready') throw new Error('選位已經開始了');
      S.status = 'open'; S.turn = 0; S.waiting = '';
      advance(S, now);
    } else if (c === 'pause') {
      if (S.status !== 'open') return;
      S.status = 'paused';
      S.remain = S.deadline ? Math.max(0, S.deadline - now) : 0;
      S.deadline = 0;
    } else if (c === 'resume') {
      if (S.status !== 'paused') return;
      S.status = 'open';
      if (S.waiting && S.perTurn > 0) S.deadline = now + Math.max(S.remain, 10000);
      advance(S, now);
    } else if (c === 'skip') {
      if ((S.status !== 'open' && S.status !== 'paused') || S.turn >= S.order.length) return;
      moveToEnd(S, S.turn);
      S.waiting = ''; S.remain = S.perTurn * 1000;
      advance(S, now);
    } else if (c === 'end') {
      S.status = 'done'; S.waiting = ''; S.deadline = 0;
    } else {
      throw new Error('未知的指令：' + c);
    }
  }

  // 給學生看的資料：公開選位順序與班名次，不公開其他人的志願
  function view(S, k, now) {
    if (!S || !S.status || S.status === 'idle') return { v: S ? S.v || 0 : 0, status: 'idle', now: now };
    var my = S.order.indexOf(k);
    return {
      v: S.v, loadedAt: S.loadedAt, status: S.status, now: now, applied: !!S.applied,
      total: S.order.length, turnPos: S.turn + 1, picked: Object.keys(S.picks).length,
      order: S.order.slice(), ranks: Object.assign({}, S.ranks), source: S.source || '',
      myPos: my + 1, ahead: my >= 0 ? Math.max(0, my - S.turn) : 0,
      myTurn: S.status === 'open' && S.waiting === k,
      deadline: S.waiting === k ? S.deadline : 0,
      remain: S.waiting === k ? S.remain : 0,
      deferred: !!S.deferred[k],
      taken: taken(S), blocked: S.blocked, seats: S.seats,
      myWishes: S.wishes[k] || [], myPick: S.picks[k] || '', myHow: S.how[k] || '',
      maxWishes: S.maxWishes, perTurn: S.perTurn,
    };
  }

  return { create: create, advance: advance, tick: tick, pick: pick, setWishes: setWishes, assign: assign, block: block, command: command, view: view, taken: taken, freeSeats: freeSeats };
})();

/* ── 投資競賽引擎 ───────────────────────────────────────────────
 * 這一段和 gas/Code.gs 最下方的 InvestEngine 是同一份程式，修改時兩邊要一起改。
 * （網頁的測試模式在手機上模擬；正式的由 Google Apps Script 計算）
 *
 * 規則：
 *   1. 第一次參加時拿到 1,000 枚投資幣；之後「不歸零」，投資組合一直延續（學習長期投資）。
 *   2. 每個月是一季：每季的名次看「這一季的報酬率」＝季末總值 ÷ 季初總值 − 1。另外有「累計報酬率」排行。
 *   3. 下單後以「當天收盤價」成交（13:30 以後下單＝下一個交易日的收盤價）。可以買零碎的單位。
 *   4. 買進、賣出都收手續費 0.1425%；賣出另收交易稅（股票 0.3%、ETF 0.1%）。
 *   5. 買進後至少要持有 3 個交易日才能賣（先買的先賣）。
 *   6. 持有的股票除息時，現金股利會自動發到現金。
 *   7. 只要有成交紀錄（至少 1 筆，每筆都寫了理由＝投資日記）就加入排行、有領獎資格；報酬率一樣就並列。
 *   8. 穩健獎：有資格、這一季報酬率是正的、平均至少一半的錢放在股票裡，每天漲跌起伏（波動度）最小的人。
 *   9. noPrize（導師）：一起排名，但不領獎、不佔同學的得獎名額、不參加穩健獎。
 * 日期一律用 'yyyy/MM/dd' 字串；季＝'yyyy/MM'。
 */
var InvestEngine = (function () {
  var RULES = {
    START: 1000, WEEKLY: 10, WEEKLY_START: '2026/11/21', FEE: 0.001425, TAX_STOCK: 0.003, TAX_ETF: 0.001, HOLD: 3, DIARY: 1,
    PRIZE: [15, 10, 10, 5, 5, 5, 5, 5, 5, 5], STEADY: 5, JOIN: 1, MIN_INV: 0.5, CLOSE: '13:30',
  };
  // group：畫面上依產業分組（可以收合）
  var STOCKS = [
    { code: '0050', name: '元大台灣50', type: 'etf', short: '0050', group: 'ETF' },
    { code: '0056', name: '元大高股息', type: 'etf', short: '高股息', group: 'ETF' },
    { code: '00632R', name: '元大台灣50反1', type: 'etf', short: '反一', group: 'ETF' },
    { code: '00631L', name: '元大台灣50正2', type: 'etf', short: '正二', group: 'ETF' },
    { code: '2330', name: '台積電', type: 'stock', short: '台積電', group: '半導體' },
    { code: '2454', name: '聯發科', type: 'stock', short: '聯發科', group: '半導體' },
    { code: '2303', name: '聯電', type: 'stock', short: '聯電', group: '半導體' },
    { code: '3711', name: '日月光投控', type: 'stock', short: '日月光', group: '半導體' },
    { code: '3443', name: '創意', type: 'stock', short: '創意', group: '半導體' },
    { code: '2408', name: '南亞科', type: 'stock', short: '南亞科', group: '半導體' },
    { code: '2344', name: '華邦電', type: 'stock', short: '華邦電', group: '半導體' },
    { code: '6515', name: '穎崴', type: 'stock', short: '穎崴', group: '半導體' },
    { code: '2317', name: '鴻海', type: 'stock', short: '鴻海', group: '電子製造／AI 伺服器' },
    { code: '2382', name: '廣達', type: 'stock', short: '廣達', group: '電子製造／AI 伺服器' },
    { code: '3231', name: '緯創', type: 'stock', short: '緯創', group: '電子製造／AI 伺服器' },
    { code: '2357', name: '華碩', type: 'stock', short: '華碩', group: '電子製造／AI 伺服器' },
    { code: '2308', name: '台達電', type: 'stock', short: '台達電', group: '電子零組件' },
    { code: '2345', name: '智邦', type: 'stock', short: '智邦', group: '電子零組件' },
    { code: '3037', name: '欣興', type: 'stock', short: '欣興', group: '電子零組件' },
    { code: '2881', name: '富邦金', type: 'stock', short: '富邦金', group: '金融' },
    { code: '2882', name: '國泰金', type: 'stock', short: '國泰金', group: '金融' },
    { code: '2891', name: '中信金', type: 'stock', short: '中信金', group: '金融' },
    { code: '2886', name: '兆豐金', type: 'stock', short: '兆豐金', group: '金融' },
    { code: '2412', name: '中華電', type: 'stock', short: '中華電', group: '電信' },
    { code: '1216', name: '統一', type: 'stock', short: '統一', group: '食品／零售' },
    { code: '2912', name: '統一超', type: 'stock', short: '統一超', group: '食品／零售' },
    { code: '1301', name: '台塑', type: 'stock', short: '台塑', group: '傳統產業' },
    { code: '2002', name: '中鋼', type: 'stock', short: '中鋼', group: '傳統產業' },
    { code: '2603', name: '長榮', type: 'stock', short: '長榮', group: '航運' },
  ];
  var TYPE = {};
  STOCKS.forEach(function (s) { TYPE[s.code] = s.type; });

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parse(s) { var a = String(s).split('/'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function fmt(d) { return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return fmt(d); }
  function isWeekday(s) { var w = parse(s).getDay(); return w > 0 && w < 6; }
  function nextWeekday(s) { do { s = addDays(s, 1); } while (!isWeekday(s)); return s; }
  function seasonOf(s) { return String(s).slice(0, 7); }
  function nextSeason(s) { var a = s.split('/'), d = new Date(+a[0], +a[1], 1); return d.getFullYear() + '/' + pad(d.getMonth() + 1); }
  /** 這一季（月）最後一個週一～週五 */
  function lastWeekday(season) {
    var a = season.split('/'), d = new Date(+a[0], +a[1], 0);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
    return fmt(d);
  }
  /** 下單後預計哪一天的收盤價成交（13:30 以前＝今天；以後或假日＝下一個平日） */
  function orderDay(ymd, hm) { return isWeekday(ymd) && hm < RULES.CLOSE ? ymd : nextWeekday(ymd); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function r6(x) { return Math.round(x * 1e6) / 1e6; }

  /** prices：{ 代號: { 日期: { c: 收盤價, div: 現金股利 } } } → 所有交易日（排序好） */
  function tradingDays(prices) {
    var set = {};
    Object.keys(prices).forEach(function (c) { Object.keys(prices[c]).forEach(function (d) { if (prices[c][d].c > 0) set[d] = 1; }); });
    return Object.keys(set).sort();
  }

  /**
   * 重算一個人從第一次下單到現在的帳本（不分季、不歸零）。
   * trades：[{ id, ymd, hm, t, side: '買'|'賣', code, amount(買的投資幣), units(賣的單位), status }]
   *   status：'已取消' 的不算；其他（待成交、已成交）都照規則重新計算。
   * days：所有交易日（tradingDays 的結果）
   */
  // 固定生效日與每週一的資金事件；重新整理只重算，不會重複發放。
  function weeklyGrants(today) {
    var out = [], d = RULES.WEEKLY_START;
    while (d <= today) {
      out.push({ d: d, amount: RULES.WEEKLY });
      var w = parse(d).getDay();
      d = addDays(d, w === 1 ? 7 : (8 - w) % 7 || 7);
    }
    return out;
  }
  function book(trades, prices, days, grants) {
    var idx = {};
    days.forEach(function (d, i) { idx[d] = i; });
    var funding = (grants || []).slice().sort(function (a, b) { return a.d.localeCompare(b.d); }), credited = 0, capital = 0;
    function fundThrough(d) {
      while (credited < funding.length && funding[credited].d <= d) {
        var amount = funding[credited++].amount;
        cash = r2(cash + amount); capital = r2(capital + amount);
      }
    }
    var cash = RULES.START, lots = {}, last = {}, fills = {}, divs = [], snaps = [];
    STOCKS.forEach(function (s) { lots[s.code] = []; });
    var pend = trades.filter(function (t) { return t.status !== '已取消'; })
      .map(function (t) { return { tr: t, eff: orderDay(t.ymd, t.hm) }; })
      .sort(function (a, b) { return a.tr.t - b.tr.t; });
    var start = pend.length ? pend.reduce(function (m, o) { return o.eff < m ? o.eff : m; }, '9999') : '9999';
    if (funding.length && funding[0].d < start) start = funding[0].d;
    var held = function (code) { return (lots[code] || []).reduce(function (s, l) { return s + l.u; }, 0); };
    var between = function (a, d) { return (idx[d] === undefined ? days.length : idx[d]) - idx[a]; };
    days.forEach(function (D) {
      STOCKS.forEach(function (s) { var p = prices[s.code] && prices[s.code][D]; if (p && p.c > 0) last[s.code] = p.c; });
      if (D < start) return;                             // 還沒開始投資
      fundThrough(D);
      // 1. 除息：前一天收盤時持有的人領現金股利
      STOCKS.forEach(function (s) {
        var p = prices[s.code] && prices[s.code][D];
        if (!p || !(p.div > 0)) return;
        var u = held(s.code);
        if (u > 1e-9) { var amt = r2(u * p.div); cash = r2(cash + amt); divs.push({ d: D, code: s.code, units: r6(u), per: p.div, amount: amt }); }
      });
      // 2. 成交
      pend.forEach(function (o) {
        if (fills[o.tr.id] || o.eff > D) return;
        var tr = o.tr, p = prices[tr.code] && prices[tr.code][D];
        if (!p || !(p.c > 0)) return;
        if (tr.side === '買') {
          var fee = r2(tr.amount * RULES.FEE), u = r6((tr.amount - fee) / p.c);
          cash = r2(cash - tr.amount);
          lots[tr.code].push({ d: D, u: u, cost: tr.amount });
          fills[tr.id] = { d: D, price: p.c, units: u, amount: tr.amount, fee: fee, tax: 0, net: -tr.amount };
        } else {
          var have = held(tr.code), want = Math.min(tr.units, have);
          if (want <= 1e-6) { fills[tr.id] = { d: D, fail: '已經沒有持股' }; return; }
          var ok = lots[tr.code].filter(function (l) { return between(l.d, D) >= RULES.HOLD; }).reduce(function (s, l) { return s + l.u; }, 0);
          if (ok < want - 1e-6) return;                 // 還沒滿 3 個交易日：等下一天
          var left = want, cost = 0;
          while (left > 1e-9 && lots[tr.code].length) {  // 先買的先賣
            var l = lots[tr.code][0], take = Math.min(l.u, left), part = l.cost * take / l.u;
            cost += part; l.cost -= part; l.u = r6(l.u - take); left = r6(left - take);
            if (l.u <= 1e-9) lots[tr.code].shift();
          }
          var gross = want * p.c, f2 = r2(gross * RULES.FEE), tax = r2(gross * (TYPE[tr.code] === 'stock' ? RULES.TAX_STOCK : RULES.TAX_ETF));
          var net = r2(gross - f2 - tax);
          cash = r2(cash + net);
          fills[tr.id] = { d: D, price: p.c, units: r6(want), amount: r2(gross), fee: f2, tax: tax, net: net, profit: r2(net - cost) };
        }
      });
      // 3. 收盤後的總值
      var inv = 0;
      STOCKS.forEach(function (s) { inv += held(s.code) * (last[s.code] || 0); });
      snaps.push({ d: D, capital: capital, v: r2(cash + inv), inv: cash + inv > 0 ? inv / (cash + inv) : 0 });
    });
    var holdings = STOCKS.map(function (s) {
      var u = held(s.code), cost = lots[s.code].reduce(function (t, l) { return t + l.cost; }, 0);
      return { code: s.code, units: r6(u), cost: r2(cost), price: last[s.code] || 0, value: r2(u * (last[s.code] || 0)), lots: lots[s.code].map(function (l) { return { d: l.d, u: l.u }; }) };
    }).filter(function (h) { return h.units > 1e-9; });
    var pending = pend.filter(function (o) { return !fills[o.tr.id]; }).map(function (o) { return o.tr.id; });
    var reserved = pend.filter(function (o) { return !fills[o.tr.id] && o.tr.side === '買'; }).reduce(function (s, o) { return s + o.tr.amount; }, 0);
    var settledCapital = capital;
    fundThrough('9999'); // 休市日也立即可用；不必等到下一個交易日。
    var value = r2((snaps.length ? snaps[snaps.length - 1].v : RULES.START) + capital - settledCapital);
    var fillDays = Object.keys(fills).filter(function (id) { return !fills[id].fail; }).map(function (id) { return fills[id].d; });
    return {
      cash: r2(cash), avail: r2(cash - reserved), value: value, capital: capital, grants: funding, total: (value - RULES.START - capital) / (RULES.START + capital),
      holdings: holdings, fills: fills, divs: divs, snaps: snaps, pending: pending, fillDays: fillDays,
      diary: fillDays.length, eligible: fillDays.length >= RULES.DIARY,
    };
  }

  /** 某一季的成績：季初總值（上一季最後一天收盤，第一次參加＝1,000）→ 季末（或到目前為止）總值 */
  function seasonStats(b, season) {
    var inS = b.snaps.filter(function (s) { return seasonOf(s.d) === season; });
    var before = b.snaps.filter(function (s) { return seasonOf(s.d) < season; });
    var v0 = before.length ? before[before.length - 1].v : RULES.START;
    var v1 = inS.length ? inS[inS.length - 1].v : v0;
    var diary = b.fillDays.filter(function (d) { return seasonOf(d) <= season; }).length;
    var c0 = before.length ? before[before.length - 1].capital || 0 : 0;
    var c1 = inS.length ? inS[inS.length - 1].capital || 0 : c0;
    var rets = [], prev = v0, priorCapital = c0;
    inS.forEach(function (s) {
      var added = (s.capital || 0) - priorCapital;
      rets.push((s.v - prev - added) / (prev + added));
      prev = s.v; priorCapital = s.capital || 0;
    });
    var mean = rets.reduce(function (s, x) { return s + x; }, 0) / (rets.length || 1);
    var vol = rets.length ? Math.sqrt(rets.reduce(function (s, x) { return s + (x - mean) * (x - mean); }, 0) / rets.length) : 0;
    return {
      start: v0, value: v1, ret: (v1 - v0 - (c1 - c0)) / (v0 + c1 - c0), total: (v1 - RULES.START - c1) / (RULES.START + c1), diary: diary, eligible: diary >= RULES.DIARY, active: diary > 0,
      seasonTrades: b.fillDays.filter(function (d) { return seasonOf(d) === season; }).length,
      vol: vol, days: rets.length, avgInv: inS.length ? inS.reduce(function (s, x) { return s + x.inv; }, 0) / inS.length : 0,
    };
  }

  /** 現在還能賣多少單位（已經滿 3 個交易日、扣掉已經掛單要賣的） */
  function sellable(b, code, days, sellDay, pendingSellUnits) {
    var h = b.holdings.find(function (x) { return x.code === code; });
    if (!h) return 0;
    var idx = {};
    days.forEach(function (d, i) { idx[d] = i; });
    var at = idx[sellDay] !== undefined ? idx[sellDay] : days.length;  // 還沒到的日子＝下一個交易日
    var ok = h.lots.filter(function (l) { return at - idx[l.d] >= RULES.HOLD; }).reduce(function (s, l) { return s + l.u; }, 0);
    return Math.max(0, r6(ok - (pendingSellUnits || 0)));
  }

  /** 排名：只有符合資格的人有名次（報酬率到 0.01% 一樣就並列）；另外算穩健獎、獎勵點數。
      noPrize（導師）：一起排名，但不領獎、不佔同學的得獎名額、不參加穩健獎 */
  function standings(list) {
    var rk = function (x) { return Math.round(x.ret * 1e4); };
    var el = list.filter(function (x) { return x.eligible; }).sort(function (a, b) { return b.ret - a.ret; });
    var rank = 0;
    el.forEach(function (x, i) { if (i === 0 || rk(x) !== rk(el[i - 1])) rank = i + 1; x.rank = rank; });
    var stu = el.filter(function (x) { return !x.noPrize; }), pr = 0;
    stu.forEach(function (x, i) { if (i === 0 || rk(x) !== rk(stu[i - 1])) pr = i + 1; x.prank = pr; x.prize = RULES.PRIZE[pr - 1] || 0; });
    el.forEach(function (x) { if (x.noPrize) { x.prank = null; x.prize = 0; } });
    var cand = stu.filter(function (x) { return x.ret > 0 && x.avgInv >= RULES.MIN_INV && x.days >= 2; })
      .sort(function (a, b) { return a.vol - b.vol || b.ret - a.ret; });
    var steady = cand[0] || null;
    list.forEach(function (x) { if (!x.eligible) { x.rank = null; x.prize = 0; } x.steady = x === steady; });
    var rest = list.filter(function (x) { return !x.eligible; }).sort(function (a, b) { return b.ret - a.ret; });
    return { list: el.concat(rest), steady: steady };
  }

  return {
    RULES: RULES, STOCKS: STOCKS, parse: parse, fmt: fmt, addDays: addDays, isWeekday: isWeekday, nextWeekday: nextWeekday,
    seasonOf: seasonOf, nextSeason: nextSeason, lastWeekday: lastWeekday, orderDay: orderDay, tradingDays: tradingDays,
    weeklyGrants: weeklyGrants, book: book, seasonStats: seasonStats, sellable: sellable, standings: standings,
  };
})();


// ── 幹部每週鼓勵：名單留存，不追扣功能啟用以前的週次 ──
function canScoreKey(key) { return !!key && (cadreRoles(key).length > 0 || courseHelperRoles(key).length > 0 || isInspector(key)); }
const WEEKLY_HEAD = ['週一', '幹部名單', '已提醒', '已結算'];
const weeklySheet = () => textSheet('幹部每週自評', WEEKLY_HEAD, [1, 2]);
function scoreWeek(date) {
  const d = date || new Date(), dow = Number(Utilities.formatDate(d, CONFIG.TIMEZONE, 'u'));
  return ymd(new Date(d.getTime() - (dow - 1) * 864e5));
}
function weeklyCompleted(rows, key, week) {
  return rows.some(r => String(r[1]) === key && String(r[5]) === key && Number(r[2]) >= 1 && r[6] instanceof Date && scoreWeek(r[6]) === week);
}
function weeklyCadreTick() {
  try { homeworkCleanup(); } catch (e) { Logger.log('繳交保留期限清理：' + e); }
  withLock(() => {
    const props = PropertiesService.getScriptProperties();
    if (Date.now() - Number(props.getProperty('WEEKLY_LAST_TICK') || 0) < 5 * 60e3) return;
    const sh = weeklySheet(), week = scoreWeek(), now = new Date();
    const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues() : [];
    const keys = scoringKeys();
    let current = rows.find(r => String(r[0]) === week);
    if (!current) { current = [week, JSON.stringify(keys), '', '']; sh.appendRow(current); rows.push(current); }
    // 更新本週名單；過去週次依當週留存的名單結算。
    current[1] = JSON.stringify(keys);
    const ps = pointsSheet(), points = ps.getLastRow() > 1 ? ps.getRange(2, 1, ps.getLastRow() - 1, HEAD_POINTS.length).getValues() : [];
    const dow = Number(Utilities.formatDate(now, CONFIG.TIMEZONE, 'u'));
    rows.forEach((r, i) => {
      const w = String(r[0]), members = JSON.parse(r[1] || '[]');
      if (w === week && dow >= 5 && !r[2]) {
        botMail(members.map(k => [k, '📣 幹部每週鼓勵：謝謝你為班上服務！請在本週日結束前，到「加扣分」幫自己加 1 分，並繼續把工作做好。已完成也請持續努力。未完成會扣 0.1 分。\n' + CONFIG.SITE_URL + '#tab=points']), '📣 幹部每週提醒');
        r[2] = ymd(now);
      }
      if (w < week && !r[3]) {
        members.filter(k => !weeklyCompleted(points, k, w)).forEach(k => {
          const id = 'WEEKLY-' + w + '-' + k;
          if (!points.some(p => String(p[7]) === id)) { const p = [now, k, -0.1, '幹部自評', w + ' 這週未幫自己加 1 分', '系統', now, id]; ps.appendRow(p); points.push(p); }
        });
        r[3] = ymd(now);
      }
      sh.getRange(i + 2, 1, 1, 4).setValues([r]);
    });
    props.setProperty('WEEKLY_LAST_TICK', String(Date.now()));
  });
}
function weeklySelfPoint(who) {
  if (who.teacher || !canScoreKey(who.key)) throw new Error('只有可評分的幹部可以登記每週鼓勵分');
  weeklyCadreTick();
  withLock(() => {
    const sh = pointsSheet(), rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, HEAD_POINTS.length).getValues() : [], week = scoreWeek();
    if (weeklyCompleted(rows, who.key, week)) throw new Error('你本週已經幫自己加過分了');
    const now = new Date();
    sh.appendRow([now, who.key, 1, '幹部自評', '每週鼓勵：做好幹部工作', who.key, now, 'SELF-' + week + '-' + who.key]);
    petLay(who.key, '幹部每週鼓勵', null, 1);
  });
  return { ok: true, rows: getPoints(7, who) };
}
/** 更新後手動執行一次：讓每週提醒不依賴有人開啟 App。 */
function setupFeatureUpdates() {
  weeklyCadreTick();
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'weeklyCadreTick')) ScriptApp.newTrigger('weeklyCadreTick').timeBased().everyHours(1).create();
}

// 每位使用者的公布欄偏好；週一自動恢復顯示，手動開啟公布欄仍可查看。
function boardPrefs(who) {
  const week = scoreWeek(), key = 'BOARD_PREF:' + mailName(who), p = arenaJson(PropertiesService.getScriptProperties().getProperty(key));
  return { repeat: controlRead('BOARD_REPEAT:' + mailName(who), []), ok: true, week: week, hidden: p && p.week === week ? p.hidden || [] : [] };
}
function setBoardPref(who, id, hidden) {
  if (!getBoard().some(p => p.id === id)) throw new Error('找不到這則公告');
  withLock(() => {
    const p = boardPrefs(who), ids = p.hidden.filter(x => x !== id);
    if (hidden) ids.push(id);
    PropertiesService.getScriptProperties().setProperty('BOARD_PREF:' + mailName(who), JSON.stringify({ week: p.week, hidden: ids }));
  });
  return boardPrefs(who);
}

// 禮物盒加贈獨立記帳：3 點不當成學業加分；滿額時蛋保留待領。
const BOX_BONUS_HEAD = ['時間', '同學', '禮物盒', '點數', '寵物蛋'];
function boxBonusRows() {
  const sh = getSS().getSheetByName('禮物盒加贈');
  return !sh || sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().map((r, i) => ({ row: i + 2, t: timeOf(r[0]), key: String(r[1]), box: String(r[2]), points: Number(r[3]) || 0, egg: String(r[4] || '') }));
}
function boxBonus(who, id) {
  if (who.teacher || who.role === 'G') return false;
  const sh = getSheet('禮物盒加贈', BOX_BONUS_HEAD);
  if (!boxBonusRows().some(x => x.key === who.key && x.box === id)) sh.appendRow([new Date(), who.key, id, 3, '']);
  try { claimBoxEggs(who.key); } catch (e) { Logger.log('禮物盒寵物蛋保留待領：' + e); }
  return true;
}
function claimBoxEggs(key) {
  boxBonusRows().filter(x => x.key === key && !x.egg).forEach(x => {
    const reason = '禮物盒加贈 ' + x.box;
    const existing = petRows().find(p => p.owner === key && p.reason === reason);
    if (existing || petLay(key, reason, x.t, 1)) getSS().getSheetByName('禮物盒加贈').getRange(x.row, 5).setValue('已領');
  });
}

// 孵蛋器：買入庫存後，選定自己的待孵／孵化中蛋使用；每次 ×2，最高 100%。
function incubatorsOf(key, rows) { return Math.max(0, (rows || spendRows()).filter(r => r.who === key).reduce((n, r) => n + (['購買孵蛋器','轉入孵蛋器'].includes(r.use)?1:['使用孵蛋器','轉出孵蛋器'].includes(r.use)||(r.use==='賣出道具'&&r.target==='incubator:incubator')?-1:0), 0)); }
function buyIncubator(who) {
  withLock(() => {
    if (!who.teacher && coinsOf(who.key).coins < 5) throw new Error('孵蛋器需要 5 點');
    addSpend(who.key, who.teacher ? 0 : 5, '購買孵蛋器', '', '');
  });
  return shopState(who);
}
function useIncubator(who, id) {
  withLock(() => {
    const x = petRows().find(p => p.id === id && p.owner === who.key);
    if (!x || (x.status !== '待孵' && x.status !== '蛋') || (x.status === '蛋' && Date.now() >= x.hatch)) throw new Error('只能對自己尚未揭曉的蛋使用');
    if (incubatorsOf(who.key) < 1) throw new Error('請先到商店購買孵蛋器（5 點）');
    const used = spendRows().filter(r => r.use === '使用孵蛋器' && r.target === id).length;
    if (PET.HATCH_OK * Math.pow(2, used) >= 1) throw new Error('這顆蛋的成功率已經是 100%');
    addSpend(who.key, 0, '使用孵蛋器', id, '成功率乘以 2');
  });
  return getPets(who);
}

function scoringKeys() {
  const roles = cadreMap(), helpers = courseHelperMap(), roster = getRoster(), outdoor = getOutdoor();
  const keys = new Set(Object.keys(roles).filter(k => roles[k].length));
  Object.keys(helpers).forEach(c => (helpers[c] || []).forEach(k => keys.add(k)));
  Object.keys(roster.inspectors || {}).filter(id => /^I\d+$/.test(id)).forEach(id => keys.add(roster.inspectors[id]));
  Object.values(outdoor && outdoor.inspectors || {}).forEach(k => keys.add(k));
  return getStudents().students.filter(k => keys.has(k));
}


// ── 2026/11：值日生、工作選填、道具管理 ──
const canControl = who => !!(who.teacher || canScoreKey(who.key));
const controlProps = () => PropertiesService.getScriptProperties();
const controlRead = (key, fallback) => { try { const p=controlProps(); let x=JSON.parse(p.getProperty(key)||'null'); if(x && x._controlChunks) x=JSON.parse(Array.from({length:x._controlChunks},(_,i)=>p.getProperty(key+':'+i)||'').join('')); return x || fallback; } catch(e) { return fallback; } };
const controlSave = (key, value) => { const p=controlProps(), text=JSON.stringify(value); if(text.length<=1800) return p.setProperty(key,text); const n=Math.ceil(text.length/1800); for(let i=0;i<n;i++)p.setProperty(key+':'+i,text.slice(i*1800,(i+1)*1800)); return p.setProperty(key,JSON.stringify({_controlChunks:n})); };
function controlAudit(who, action, target, detail) {
  getSheet('管理操作紀錄', ['時間', '操作人', '動作', '對象', '內容']).appendRow([new Date(), who.teacher ? CONFIG.TEACHER_NAME : who.key, action, target, String(detail || '')]);
}
function ignoredStudents() { return new Set(controlRead('IGNORED_STUDENTS', [])); }

function manageIgnoredStudents(who, command) {
  if (!who.teacher) throw new Error('只有導師可以設定暫停參與班務');
  const students = getStudents(true).students;
  if (command.act === 'setIgnoredStudent') withLock(() => {
    const key = String(command.key || '');
    if (!students.includes(key)) throw new Error('找不到這位同學');
    const ignored = ignoredStudents();
    if (command.ignored) ignored.add(key);
    else ignored.delete(key);
    controlSave('IGNORED_STUDENTS', [...ignored]);
    controlAudit(who, command.ignored ? '暫停參與班務' : '恢復參與班務', key, '');
  });
  return {ok:true, students, ignored:[...ignoredStudents()]};
}

function skipIgnoredWorkTurns(state) {
  const ignored=ignoredStudents();
  state.order=Array.isArray(state.order)?state.order:[];state.picks=state.picks||{};
  state.turn=Math.max(0,Number(state.turn)||0);
  while(state.open && state.turn<state.order.length && (ignored.has(state.order[state.turn]) || state.picks[state.order[state.turn]]))state.turn++;
  if(state.open && state.turn>=state.order.length){state.open=false;state.pendingSync=!state.manualEditAt;}
}

function classControl(who, c) {
  if (who.role === 'G') throw new Error('請使用班級帳號');
  switch (c.act) {
    case 'ignoredStudents': case 'setIgnoredStudent': return manageIgnoredStudents(who,c);
    case 'itemsRemove': return adminRemoveItem(who, c);
    case 'absence': return recordAbsence(who, c);
    case 'absences':
      if (!canControl(who)) throw new Error('只有導師或幹部可查看曠課登記總表');
      return { ok:true, rows:leaveRows().filter(x=>x.type==='曠課').slice(-100).reverse().map(x=>({...leavePub(x),cancelBy:x.cancelBy,upd:x.upd})) };
    case 'boardRepeat': return boardRepeat(who, c);
    case 'dutyChange': return dutyChangeV2(who, c);
    case 'jobs': return workPickView(who);
    case 'jobsConfig': return workPickConfigure(who, c);
    case 'jobsStart': return workPickStart(who, c);
    case 'jobsPick': return workPickChoose(who, c);
    case 'jobsApply': return workPickApply(who, c);
    case 'jobsStop':
      if (!who.teacher) throw new Error('只有導師可以控制工作選填');
      withLock(() => { const s = controlRead('WORK_PICK', {}); s.open = false; controlSave('WORK_PICK', s); controlAudit(who, '停止工作選填', '', ''); });
      return workPickView(who);
    case 'jobsSkip':
      if (!who.teacher) throw new Error('只有導師可以跳過選填');
      withLock(() => { const s = controlRead('WORK_PICK', {}); if (!s.open) throw new Error('尚未開放'); if (s.mode === 'online') throw new Error('線上選填須等目前同學選完'); const k = s.order[s.turn]; s.order.push(s.order.splice(s.turn, 1)[0]); controlSave('WORK_PICK', s); controlAudit(who, '選填延後', k, '移至最後'); });
      return workPickView(who);
    default: return dutyStateV2(who);
  }
}
function recordAbsence(who, c) {
  if (!canControl(who)) throw new Error('只有導師或幹部可以登記曠課');
  const key = String(c.key || ''), date = String(c.date || ymd(new Date()));
  if (getStudents().students.indexOf(key) < 0 || !/^\d{4}\/\d\d\/\d\d$/.test(date)) throw new Error('請選同學與日期');
  const a = c.fromP == null ? 0 : Number(c.fromP), b = c.toP == null ? 7 : Number(c.toP);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b > 7 || b < a) throw new Error('請確認曠課節次（早自習為 0，第 1～7 節）');
  withLock(() => {
    assertLeaveAvailable(leaveRows(), {key,from:date,to:date,fromP:a,toP:b});
    const now = new Date(), by = who.teacher ? CONFIG.TEACHER_NAME : who.key;
    leaveSheet().appendRow([Utilities.getUuid().slice(0, 8), now, key, '曠課', date, a, date, b, String(c.note || '').slice(0, 200), '已確認', '', '曠課登記（不需假卡）', by, now, '', '']);
    controlAudit(who, '登記曠課', key, date + ' 第' + a + '～' + b + '節');
  });
  return { ok: true };
}
function dutyDateAdd(d, n) { return ymd(new Date(Utilities.parseDate(d, CONFIG.TIMEZONE, 'yyyy/MM/dd').getTime() + n * 864e5)); }
function dutySchoolDay(d) { return Number(Utilities.formatDate(Utilities.parseDate(d, CONFIG.TIMEZONE, 'yyyy/MM/dd'), CONFIG.TIMEZONE, 'u')) <= 5; }
function dutyStudentOrder(a, b) { const na = Number((a.match(/\d+/) || [0])[0]), nb = Number((b.match(/\d+/) || [0])[0]); return na - nb || a.localeCompare(b); }
function dutyAlignCursor(s, list, all, date, departments = ['多', '料']) {
  for (const dept of departments) {
    const pool = all.filter(k => k.startsWith(dept)).sort(dutyStudentOrder);
    // 補當與隔日續任不推動正常輪序；其餘依畫面上該科第二個名額往後接續。
    const regular = list.filter(k => pool.includes(k) && !(s.repeat || []).includes(k) && !(s.hold || []).some(x => x.key === k && !x.done && x.expires >= date));
    if (regular.length) s.cursor[dept] = (pool.indexOf(regular[regular.length - 1]) + 1) % pool.length;
  }
}
function dutyTickV2() {
  return withLock(() => {
    const today = ymd(new Date()), all = getStudents().students;
    const s = controlRead('DUTY_AUTO_V2', { last: dutyDateAdd(today, -1), cursor: { 多: 0, 料: 0 }, hold: [], repeat: [], days: {} });
    if (!s.cursorFixV3) {
      // 修復舊版手動名單未接續游標；保留今天與歷史名單，只調整後續輪序。
      const latest = Object.keys(s.days).filter(d => d <= today).sort().pop();
      if (latest && s.days[latest].by !== '系統自動排班') dutyAlignCursor(s, s.days[latest].list || [], all, latest);
      s.cursorFixV3 = true;
    }
    const hold = (k, date, reason) => { if (!s.hold.some(x => x.key === k && !x.done && x.expires >= date)) s.hold.push({ id: Utilities.getUuid().slice(0,8), key: k, date, expires: dutyDateAdd(date, 7), reason }); };
    const assign = (d, row, useRepeat = false) => {
      const away = cleanLeaves(d).leaves, list = row.list || [];
      // 今日排好後才登記的請假／曠課，也要補位。
      row.list = list.filter(k => { if (!all.includes(k)) return false; if (away[k]) { hold(k, d, away[k].join('、')); return false; } return true; });
      for (const dept of ['多', '料']) {
        const pool = all.filter(k => k.startsWith(dept)).sort(dutyStudentOrder);
        const candidates = useRepeat ? s.repeat.filter(k => all.includes(k) && k.startsWith(dept)) : [];
        s.repeat = s.repeat.filter(k => !candidates.includes(k));
        for (const k of candidates) {
          if (away[k]) { hold(k, d, away[k].join('、')); continue; }
          if (!row.list.includes(k) && row.list.filter(x => x.startsWith(dept)).length < 2) row.list.push(k);
          else if (!row.list.includes(k)) s.repeat.push(k);
        }
        for (let attempts = 0; attempts < pool.length && row.list.filter(k => k.startsWith(dept)).length < 2; attempts++) {
          const pos = (s.cursor[dept] || 0) % Math.max(1, pool.length), k = pool[pos]; s.cursor[dept] = (pos + 1) % Math.max(1, pool.length);
          if (!k || row.list.includes(k)) continue;
          if (s.hold.some(x => x.key === k && !x.done && x.expires >= d)) continue;
          if (away[k]) { hold(k, d, away[k].join('、')); continue; }
          row.list.push(k);
        }
      }
      row.date = d; row.by = row.by || '系統自動排班'; row.status = row.status || {};
      return row;
    };
    // 不回溯啟用前的日期；停用超過一個月時從最近一個月補排。
    let d = dutyDateAdd(s.last, 1);
    if (d < dutyDateAdd(today, -31)) d = dutyDateAdd(today, -31);
    for (; d <= today; d = dutyDateAdd(d, 1)) {
      if (dutySchoolDay(d)) {
        const existing = d === today ? getDuty() : null;
        if (existing && existing.list.length === 4) dutyAlignCursor(s, existing.list, all, d);
        s.days[d] = assign(d, existing && existing.list.length === 4 ? { list: existing.list, by: existing.by } : { list: [] }, true);
      }
      s.last = d;
    }
    if (dutySchoolDay(today) && s.days[today]) s.days[today] = assign(today, s.days[today]);
    Object.keys(s.days).filter(d => d < dutyDateAdd(today, -10)).forEach(d => delete s.days[d]);
    s.hold = s.hold.filter(x => x.expires >= dutyDateAdd(today, -7));
    controlSave('DUTY_AUTO_V2', s);
    return s;
  });
}
function dutyStateV2(who) {
  const s = dutyTickV2(), date = ymd(new Date()), today = s.days[date] || { date, list: [], status: {}, by: '非上課日' };
  return { ok: true, today, hold: s.hold.filter(x => !ignoredStudents().has(x.key) && !x.done && x.expires >= date), history: s.days, canEdit: canControl(who), repeat: s.repeat };
}
function dutyChangeV2(who, c) {
  if (!canControl(who)) throw new Error('只有導師或幹部可調整值日生');
  dutyTickV2();
  withLock(() => {
    const s = controlRead('DUTY_AUTO_V2', {}), date = ymd(new Date()), row = s.days[date];
    if (!row) throw new Error('今天不是排班日');
    if (c.action === 'bad') {
      if (!row.list.includes(c.key)) throw new Error('不是今日值日生');
      row.status[c.key] = '工作未完成，隔日續任';
      if (!s.repeat.includes(c.key)) s.repeat.push(c.key);
    } else if (c.action === 'good') {
      row.status[c.key] = '已完成'; s.repeat = s.repeat.filter(k => k !== c.key);
    } else {
      const all = getStudents().students, away = cleanLeaves(date).leaves;
      const list = (c.list || []).map(String);
      if (list.length !== 4 || new Set(list).size !== 4 || list.some(k => !all.includes(k))) throw new Error('必須選擇四位不同的同學');
      if (['多','料'].some(d => list.filter(k => k.startsWith(d)).length !== 2)) throw new Error('每科必須剛好兩位');
      if (list.some(k => away[k])) throw new Error('今日請假或曠課不能排值日生');
      const changed = ['多','料'].filter(dept => list.filter(k => k.startsWith(dept)).join('|') !== row.list.filter(k => k.startsWith(dept)).join('|'));
      dutyAlignCursor(s, list, all, date, changed);
      row.list = list; s.hold.forEach(x => { if (list.includes(x.key)) x.done = date; });
      s.repeat = s.repeat.filter(k => !list.includes(k));
    }
    row.by = who.teacher ? CONFIG.TEACHER_NAME : who.key;
    controlSave('DUTY_AUTO_V2', s); controlAudit(who, '調整值日生', c.key || date, JSON.stringify(c));
  });
  return dutyStateV2(who);
}
// 定時更新讓白板不必重新登入；同時保留讀取時的補排。

/** 僅列本人仍持有的可用庫存；免費獲得的物品也依商店定價半價出售。 */
function sellableItems(key) {
  const items=[], prices=GIFT_CARDS(), spend=spendRows(), today=ymd(new Date());
  const add=(type,id,name,n,price)=>{if(n>0&&Number.isFinite(price)&&price>=0)items.push({type,id,name,n,price,refund:Math.round(price*50)/100});};
  Object.entries(heldCards(key,cardRows(),spend)).forEach(([id,n])=>{if(id!=='孵蛋器'&&prices[id]!=null)add('card',id,id,n,Number(prices[id]));});
  add('incubator','incubator','孵蛋器',incubatorsOf(key,spend),5);
  const cat=catalog();
  invRows().filter(x=>x.owner===key&&x.exp>=today).forEach(x=>{const a=cat.find(a=>a.id===x.acc);add('acc',x.id,x.name,1,a?Number(a.price):Number(x.price));});
  ridesOf(spend,key).forEach(id=>add('ride',id,PET_RIDES[id],1,RIDE_PRICE));
  return items;
}
function sellItem(who,type,id) {
  if(who.role==='G'||(!who.teacher&&getStudents().students.indexOf(who.key)<0))throw new Error('只有本班成員可以賣出自己的道具');
  withLock(()=>{
    const item=sellableItems(who.key).find(x=>x.type===String(type)&&x.id===String(id));
    if(!item)throw new Error('你已沒有這個道具，請重新整理');
    // 一筆交易同時記錄庫存減少與點數收入，避免部分寫入造成重複領點。
    addSpend(who.key,-item.refund,'賣出道具',item.type+':'+item.id,item.name+' ×1，原價 '+item.price+' 點，半價 '+item.refund+' 點');
    if(item.type==='ride'){
      const rm=rideMap(),mine=petRows().filter(x=>x.owner===who.key).map(x=>x.id);
      Object.keys(rm).forEach(k=>{if(mine.includes(k)&&rm[k].v===item.id)delete rm[k];});
      PropertiesService.getScriptProperties().setProperty('PET_RIDE',JSON.stringify(rm));
    }
  });return shopState(who);
}
function adminItemList() {
  const students = getStudents().students, spend = spendRows(), cards = cardRows(), inv = invRows(), today = ymd(new Date()), fx = drawFx();
  return students.map(key => {
    const items = [];
    Object.entries(heldCards(key, cards, spend)).forEach(([name, n]) => { if (n > 0) items.push({ type: 'card', id: name, name, n }); });
    const incubators = incubatorsOf(key, spend); if (incubators) items.push({ type:'incubator',id:'incubator',name:'孵蛋器',n:incubators });
    inv.filter(x => x.owner === key && x.exp >= today).forEach(x => items.push({type:'acc',id:x.id,name:'配件：'+x.name,n:1}));
    ridesOf(spend,key).forEach(k => items.push({type:'ride',id:k,name:'交通工具：'+PET_RIDES[k],n:1}));
    fx.sure.filter(x => x.by === key).forEach(x => items.push({type:'effect',id:x.id,name:'已設定：抽籤必中卡',n:1}));
    const tr = fx.transfers.filter(x => x.from === key).pop(); if (tr) items.push({type:'effect',id:tr.id,name:'生效中：抽籤轉移卡',n:1});
    spend.filter(x => x.who === key && ['小太陽卡','小雨傘卡'].includes(x.use) && x.note >= today).forEach(x => items.push({type:'effect',id:x.id,name:'生效中：'+x.use,n:1}));
    return { key, items };
  });
}
function adminRemoveItem(who, c) {
  if (!who.teacher) throw new Error('只有導師可以移除道具');
  if (c.type === 'ride') { rideRemove(who,c.key,c.id); controlAudit(who,'移除道具',c.key,'交通工具 '+c.id); return shopState(who); }
  withLock(() => {
    const row = adminItemList().find(x => x.key === c.key), item = row && row.items.find(x => x.type === c.type && x.id === c.id);
    if (!item) throw new Error('這個道具已不存在，請重新整理');
    const n = Math.max(1, Math.round(Number(c.n) || 1)); if (n > item.n) throw new Error('移除數量超過持有數量');
    if (c.type === 'card') getSheet(SHEET_CARDS,HEAD_CARDS).appendRow([new Date(),c.key,c.id,-n,'導師事後移除']);
    else if (c.type === 'incubator') for(let i=0;i<n;i++) addSpend(c.key,0,'使用孵蛋器','教師移除','教師事後移除');
    else if (c.type === 'acc') { const x=invRows().find(x=>x.id===c.id); getSheet(SHEET_INV,HEAD_INV).getRange(x.row,8).setValue(dutyDateAdd(ymd(new Date()),-1)); }
    else if (c.type === 'effect') {
      const sh=getSheet(SHEET_SPEND,HEAD_SPEND), rows=sh.getRange(2,1,sh.getLastRow()-1,HEAD_SPEND.length).getValues(),i=rows.findIndex(r=>String(r[6])===c.id);
      if(i<0)throw new Error('找不到道具');sh.getRange(i+2,6).setValue(['小太陽卡','小雨傘卡'].includes(String(rows[i][3])) ? '1900/01/01' : '已使用（導師移除）');
    } else throw new Error('無法移除此道具');
    controlAudit(who,'移除道具',c.key,item.name+' ×'+n+'（不退點）');
  });
  return shopState(who);
}
function workDefinitions() { const defs=controlRead('WORK_DEFS',[]);defs.forEach(d=>{if(d.id==='out:I1')d.name='外掃北區檢查人員';if(d.id==='out:I2')d.name='外掃南區檢查人員';});if(defs.length)for(const id of ['out:I1','out:I2'])if(!defs.some(d=>d.id===id))defs.push({id,name:id==='out:I1'?'外掃北區檢查人員':'外掃南區檢查人員',cap:1});return defs; }
function workFixedKeys() {
  const students = getStudents().students;
  const configured = getRoster().inspectors?.I1;
  if (students.includes(configured)) return [configured];
  const roles = cadreMap();
  const officers = students.filter(key => (roles[key] || []).some(role => /衛生|環保/.test(role)));
  return officers.length === 1 ? officers : [];
}
function normalizeWorkDefinitions(input) {
  const defs=(input||[]).filter(x=>/^(in|out):J\d+$|^out:I[12]$/.test(x.id)).map(x=>({id:x.id,name:String(x.name).slice(0,90),cap:/^out:I[12]$/.test(x.id)?1:Math.max(0,Math.min(44,Math.round(Number(x.cap)||0)))}));
    if(!defs.length || new Set(defs.map(x=>x.id)).size!==defs.length)throw new Error('工作設定不完整');
  return defs;
}
function workPickConfigure(who,c) {
  if(!who.teacher)throw new Error('只有導師可以更改各區人數');
  withLock(()=>{
    const old=controlRead('WORK_PICK',{});if(old.open)throw new Error('請先停止選填再調整人數');
    const defs=normalizeWorkDefinitions(c.defs);
    controlSave('WORK_DEFS',defs);controlAudit(who,'調整掃區人數','',JSON.stringify(defs));
  });return workPickView(who);
}
function workCapacity(defs, count, fixed=0) {
  const inside=defs.filter(d=>d.id.startsWith('in:')).reduce((n,d)=>n+Number(d.cap||0),0);
  const outside=defs.filter(d=>d.id.startsWith('out:')).reduce((n,d)=>n+Number(d.cap||0),0);
  return {inside,outside,total:inside+outside,students:count,fixed,required:Math.max(0,count-fixed),shortage:Math.max(0,count-fixed-inside-outside),configured:defs.length>0};
}
function workCapacityError(defs,count) {
  const c=workCapacity(defs,count);
  return `總名額不足：內掃 ${c.inside} ＋外掃 ${c.outside} ＝ ${c.total} 個；需選填 ${count} 人，還差 ${c.shortage} 個名額。請調整各掃區人數並儲存。`;
}
function workPickView(who) {
  const s=withLock(()=>{const state=controlRead('WORK_PICK',{open:false,order:[],turn:0,picks:{}}),before=JSON.stringify(state);skipIgnoredWorkTurns(state);if(JSON.stringify(state)!==before)controlSave('WORK_PICK',state);return state;});
  const ignored = ignoredStudents();
  const order = s.order.filter(key => !ignored.has(key));
  const turn = s.order.slice(0,s.turn).filter(key => !ignored.has(key)).length;
  const picks = Object.fromEntries(Object.entries(s.picks || {}).filter(([key]) => !ignored.has(key)));
  return {ok:true,...s,order,turn,picks,capacity:workCapacity(workDefinitions(),getStudents().students.length,workFixedKeys().length),defs:workDefinitions(),teacher:!!who.teacher,myTurn:!!(s.open&&s.order[s.turn]===who.key)};
}
function workPickStart(who,c) {
  if(!who.teacher)throw new Error('只有導師可以開放工作選填');
  const rank=rankOrder(who,c.exam),defs=workDefinitions(),fixed=workFixedKeys();
  if (fixed.length !== 1) throw new Error('請先指定一位固定的環保股長，再開放工作選填。');
  rank.order=rank.order.filter(k=>!fixed.includes(k));
  if(!defs.length)throw new Error('尚未儲存工作名額設定，請先展開「導師設定各掃區人數」並儲存。');
  if(workCapacity(defs,rank.order.length).shortage)throw new Error(workCapacityError(defs,rank.order.length));
  withLock(()=>{
    if(controlRead('WORK_PICK',{}).open)throw new Error('選填已經進行中');
    const state = {open:true,mode:c.mode === 'online' ? 'online' : c.mode === 'live' ? 'live' : undefined,order:rank.order,turn:0,picks:{},exam:Number(c.exam)||0,
      label:rank.label,fixed:fixed[0],session:Utilities.getUuid(),started:Date.now(),pendingSync:true};
    controlSave('WORK_PREVIOUS_ROSTER', {session:state.session, roster:rosterWithOutdoor()});
    controlSave('WORK_PICK', state);
    syncWorkPicks(state, defs);
    controlAudit(who,'開放工作選填','',rank.label);
  });return workPickView(who);
}
function workPickChoose(who,c) {
  withLock(()=>{
    const s=controlRead('WORK_PICK',{}),defs=workDefinitions(),def=defs.find(d=>d.id===c.id);
    skipIgnoredWorkTurns(s);
    if ((c.session && c.session !== s.session) || (c.current && c.current !== s.order[s.turn])) throw new Error('選填輪次已變更，請重新確認');
    if (s.mode === 'live' && !who.teacher) throw new Error('現場選填由導師登記');
    if (s.mode === 'online' && who.teacher) throw new Error('線上選填由輪到的同學自行選擇');
    if(!s.open||(!who.teacher&&s.order[s.turn]!==who.key))throw new Error('還沒輪到你選工作');
    const k=s.order[s.turn];if(!k||!def||!def.cap)throw new Error('這個工作不開放選填');
    if(Object.values(s.picks).filter(id=>id===c.id).length>=def.cap)throw new Error('這個掃區人數已滿');
    s.picks[k]=c.id;s.turn++;
    skipIgnoredWorkTurns(s);
    if (!s.open || s.appliedAt) s.pendingSync = true;
    controlSave('WORK_PICK', s);
    controlAudit(who, '選取工作', k, def.name);
    if (s.pendingSync) syncWorkPicks(s, defs);
  });
  return workPickView(who);
}

function workPickApply(who, command) {
  if (!who.teacher) throw new Error('只有導師可以同步選填名單');
  withLock(() => {
    const state = controlRead('WORK_PICK', {});
    if(state.manualEditAt)throw new Error('工作分配已由人工修改，不能再同步舊選填名單');
    if (!state.session || state.session !== command.session || (!state.pendingSync && !Object.keys(state.picks || {}).length)) {
      throw new Error('選填名單已變更，請重新讀取。');
    }
    syncWorkPicks(state, workDefinitions());
    controlAudit(who, '同步工作選填', '', state.session);
  });
  return workPickView(who);
}

function syncWorkPicks(state, defs) {
  const ignored = ignoredStudents();
  const fixed = state.fixed || workFixedKeys()[0];
  if (!fixed) throw new Error('請先指定一位固定的環保股長，再同步工作分配。');
  for (const area of ['in','out']) {
    const extraKey = area === 'in' ? 'ROSTER_EXTRA_IN' : 'ROSTER_EXTRA_OUT';
    const extra = controlRead(extraKey, {});
    const sheet = getSheet(area === 'in' ? SHEET_ROSTER : SHEET_OUT, HEAD_ROSTER);
    const rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow()-1, 4).getValues() : [];
    const updates = defs.filter(def => def.id.startsWith(area+':')).map(def => {
      const id = def.id.split(':')[1];
      const names = Object.keys(state.picks).filter(key => !ignored.has(key) && key !== fixed && state.picks[key] === def.id);
      if (!id.startsWith('I')) extra[id] = names;
      return {id, label:def.name, names};
    });
    if (area === 'in') updates.push({id:'I1',label:'環保股長',names:ignored.has(fixed) ? [] : [fixed]});
    for (const {id,label,names} of updates) {
      const index = rows.findIndex(row => String(row[0]).trim() === id);
      const values = [names[0] || '', names[1] || ''];
      if (index < 0) sheet.appendRow([id, label, ...values]);
      else if (String(rows[index][2] || '') !== values[0] || String(rows[index][3] || '') !== values[1]) {
        sheet.getRange(index+2, 3, 1, 2).setValues([values]);
      }
    }
    controlSave(extraKey, extra);
  }
  state.fixed = fixed;
  state.pendingSync = false;
  state.appliedAt = Date.now();
  controlSave('WORK_PICK', state);
}

function boardRepeat(who, c) {
  withLock(() => {
    if(!getBoard(who).some(p=>p.id===String(c.id)))throw new Error('找不到這則公告');
    const key='BOARD_REPEAT:'+mailName(who), ids=controlRead(key,[]).filter(id=>id!==c.id);if(c.repeat)ids.push(c.id);controlSave(key,ids);
    controlAudit(who,'公告每日重複',c.id,c.repeat?'開啟':'關閉');
  });return boardPrefs(who);
}

function authorizeRequest(req) {
    // who：{ teacher } 或 { key, role: 'S'學生 / 'C'幹部 }
    let who;
    if (req.sid) {
      const v = readSession(String(req.sid));
      if (!v) return { ok: false, error: '登入已過期，請重新登入', code: 'session' };
      const m = v.match(/^([SCG])\|(.*)$/);
      who = m ? { role: m[1], key: m[2] } : { role: 'S', key: v };
      if (who.role !== 'G') { const code = faceCode(who.key), current = code && getStudents().students.find(k => faceCode(k) === code); if(current) who.key = current; }
      if (who.role !== 'G' && ignoredStudents().has(who.key)) return {ok:false,error:'此帳號已暫停參與班務',code:'session'};
      const ok = who.role === 'G' ? GUEST_OK[req.action]
        : who.role === 'C' ? CADRE_OK[req.action] || ['stuState', 'stuPick'].includes(req.action) || (CHECKER_OK[req.action] && isInspector(who.key))
        : STUDENT_OK[req.action] || (MONITOR_OK[req.action] && isMonitor(who.key)) || (['addPoints', 'getPoints', 'delPoints'].indexOf(req.action) >= 0 && canScoreKey(who.key));
      if (!ok) return { ok: false, error: '沒有權限' };
    } else {
      if (req.token == null || normPw(req.token) !== normPw(CONFIG.TOKEN)) return { ok: false, error: '密碼錯誤', code: 'token' };
      who = { teacher: true, key: CONFIG.TEACHER_NAME };
    }
    return {ok:true,who:who};
}
