/* Royal Laundry starter app. Requires config.js and a Supabase project. */
(() => {
  const cfg = window.APP_CONFIG || {};
  const hasConfig = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("YOUR-PROJECT") && !cfg.SUPABASE_ANON_KEY.includes("YOUR_");
  const $ = id => document.getElementById(id);
  let sb = null, currentUser = null, items = [], billsCache = [], currentBillId = null, pendingSmsLink = null, journalRefreshTimer = null, collectionBillsCache = [], collectionFilter = "pending", collectionSort = "ascending";
  let customerBillsCache = [], selectedCustomerKey = null;
  const money = n => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(n)||0);
  const isoToday = () => new Date().toISOString().slice(0,10);
  const safe = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  if (window.supabase && hasConfig) sb = window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);

  function message(id, text, error=false){ const el=$(id); if(el){el.textContent=text;el.style.color=error?"#b42318":"#145da0";} }
  function showAuth(){ $("authView").classList.remove("hidden"); $("appView").classList.add("hidden"); $("logoutBtn").classList.add("hidden"); }
  function showApp(user){ currentUser=user; $("authView").classList.add("hidden"); $("appView").classList.remove("hidden"); $("logoutBtn").classList.remove("hidden"); $("accountInfo").textContent="Signed in as "+(user.email||"account"); setPage("new"); loadBills(); }
  
function isJournalSectionOpen() {
  return $("journalPage") && !$("journalPage").classList.contains("hidden");
}

function setJournalTab(panelId) {
  document.querySelectorAll(".journal-subpage").forEach(panel =>
    panel.classList.toggle("active", panel.id === panelId)
  );
  document.querySelectorAll(".journal-tab").forEach(button =>
    button.classList.toggle("active", button.dataset.journalTab === panelId)
  );
}

function setPage(name) {
  document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
  $(name + "Page").classList.remove("hidden");

  document.querySelectorAll(".tab").forEach(b =>
    b.classList.toggle("active", b.dataset.page === name)
  );

  $("pageTitle").textContent = ({
    new: "New bill",
    saved: "Saved bills",
    dressPhotos: "Dress Photos",
    settings: "Settings",
    journal: "Journal & Ledger",
    totalPayments: "Total Payments",
    clothesCollection: "Clothes Collection",
    customers: "Customers",
    dashboard: "Business Dashboard",
    reports: "Business Reports"
  })[name];

  if (name === "dashboard") loadBusinessDashboard();
  if (name === "reports") loadBusinessReports();
  if (name === "saved") renderSaved();
  if (name === "dressPhotos") loadDressPhotos();
  if (name === "customers") loadCustomerHistory();
  if (name === "totalPayments") loadTotalPayments();
  if (name === "clothesCollection") loadCollectionBills();

  if (name === "journal") {
    loadJournal();
    if (!journalRefreshTimer) {
      journalRefreshTimer = setInterval(() => {
        if (!document.hidden && isJournalSectionOpen()) loadJournal();
      }, 30000);
    }
  } else if (journalRefreshTimer) {
    clearInterval(journalRefreshTimer);
    journalRefreshTimer = null;
  }
}
  
  document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.page)));
  $("refreshDressPhotosBtn").addEventListener("click", loadDressPhotos);
  document.querySelectorAll(".journal-tab").forEach(button =>
    button.addEventListener("click", () => setJournalTab(button.dataset.journalTab))
  );
  $("billDate").value=isoToday();
  function addItem(item={name:"",qty:1,wash:0,iron:0,dry:0}){
    const id=crypto.randomUUID ? crypto.randomUUID() : String(Date.now()+Math.random());
    items.push({id,...item}); renderItems();
  }
  function calcItem(i){return (Number(i.qty)||0)*((Number(i.wash)||0)+(Number(i.iron)||0)+(Number(i.dry)||0));}
  function getTotal(){return items.reduce((s,i)=>s+calcItem(i),0);}
  function renderItems(){
    $("itemsBody").innerHTML=items.map(i=>`<tr data-id="${safe(i.id)}">
      <td><input class="item-name" data-field="name" aria-label="Item name" placeholder="Shirt" value="${safe(i.name)}"></td>
      <td><input data-field="qty" aria-label="Quantity" type="number" min="1" value="${Number(i.qty)||1}"></td>
      <td><input data-field="wash" aria-label="Washing rate" type="number" min="0" step=".5" value="${Number(i.wash)||0}"></td>
      <td><input data-field="iron" aria-label="Ironing rate" type="number" min="0" step=".5" value="${Number(i.iron)||0}"></td>
      <td><input data-field="dry" aria-label="Dry cleaning rate" type="number" min="0" step=".5" value="${Number(i.dry)||0}"></td>
      <td class="line-total">${money(calcItem(i))}</td><td><button type="button" data-remove="${safe(i.id)}" aria-label="Remove item">×</button></td></tr>`).join("");
    $("itemsBody").querySelectorAll("input").forEach(inp=>inp.addEventListener("input",e=>{
      const tr=e.target.closest("tr"), item=items.find(x=>x.id===tr.dataset.id); if(!item)return;
      const f=e.target.dataset.field; item[f]=f==="name"?e.target.value:Number(e.target.value)||0;
      tr.querySelector(".line-total").textContent=money(calcItem(item)); updatePreview();
    }));
    $("itemsBody").querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{items=items.filter(i=>i.id!==b.dataset.remove);renderItems();}));
    updatePreview();
  }
 
function updatePreview(){
  const total = getTotal();

  $("grandTotal").textContent = money(total);
  $("previewTotal").textContent = money(total);

  $("previewCustomer").textContent = $("customerName").value || "—";
  $("previewPhone").textContent = $("customerPhone").value || "—";

  $("previewDate").textContent = $("billDate").value || "—";
  $("previewDelivery").textContent = $("deliveryDate").value || "—";
  const paymentStatus = $("paymentStatus").value || "PAYMENT PENDING";
const paymentBadge = $("previewPaymentStatus");

paymentBadge.textContent = paymentStatus;
paymentBadge.classList.toggle("paid", paymentStatus === "PAID");
paymentBadge.classList.toggle("pending", paymentStatus === "PAYMENT PENDING");
const notes = $("notes").value.trim();
$("previewNotes").textContent = notes;
$("previewNotesRow").style.display = notes ? "block" : "none";
  const billNo = $("billNumber").value.trim() || "—";

  $("previewBillNo").textContent = billNo;
  $("billNumberChip").textContent = "Bill # " + billNo;

  $("previewItems").innerHTML = items
    .filter(i => i.name.trim())
    .map(i => `<tr>
      <td>${safe(i.name)}</td>
      <td>${Number(i.qty) || 0}</td>
      <td>${money(calcItem(i))}</td>
    </tr>`)
    .join("");
}

["customerName","customerPhone","billNumber","billDate","deliveryDate","notes"].forEach(id=>$(id).addEventListener("input",updatePreview));
$("paymentStatus").addEventListener("change", updatePreview);  $("addItemBtn").addEventListener("click",()=>addItem());
  $("resetBillBtn").addEventListener("click",()=>resetForm());
  $("printBtn").addEventListener("click",()=>window.print());
  $("shareImageWhatsAppBtn").addEventListener("click", shareBillAsImage);
  $("shareImageWhatsAppBusinessBtn").addEventListener("click", shareBillAsImage);
  $("sendBillSmsBtn").addEventListener("click", () => {
    if (pendingSmsLink) window.location.href = pendingSmsLink;
  });
  $("sendBillWhatsAppBtn").addEventListener("click", async () => {
    $("shareChoices").classList.add("hidden");
    await shareBillAsImage();
  });
  $("sendBillWhatsAppBusinessBtn").addEventListener("click", async () => {
    $("shareChoices").classList.add("hidden");
    await shareBillAsImage();
  });
  $("sendBillLaterBtn").addEventListener("click", () => {
    $("shareChoices").classList.add("hidden");
    message("billMessage", "Bill saved. You can share it later using the receipt buttons.");
  });

  async function shareBillAsImage() {
    const buttons = [
      "shareImageWhatsAppBtn",
      "shareImageWhatsAppBusinessBtn",
      "sendBillWhatsAppBtn",
      "sendBillWhatsAppBusinessBtn"
    ].map(id => $(id)).filter(Boolean);
    const receipt = $("receiptPreview");
    if (!window.html2canvas) {
      message("billMessage", "Image sharing could not load. Please check your internet connection and try again.", true);
      return;
    }

    buttons.forEach(button => { button.disabled = true; });
    try {
      const canvas = await window.html2canvas(receipt, {
        scale: Math.min(3, Math.max(2, window.devicePixelRatio || 2)),
        backgroundColor: "#ffffff",
        useCORS: true,
        logging: false,
        ignoreElements: element => element.classList?.contains("no-print")
      });

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(result => result ? resolve(result) : reject(new Error("Could not create image.")), "image/png");
      });
      const billNo = ($("billNumber").value.trim() || "bill").replace(/[^a-z0-9_-]/gi, "-");
      const file = new File([blob], "Royal-Laundry-Bill-" + billNo + ".png", { type: "image/png" });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "Royal Laundry Bill",
          text: "Royal Laundry & Dry Cleaners bill"
        });
        message("billMessage", "Choose WhatsApp in the share menu to send the bill image.");
      } else {
        const imageUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = imageUrl;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(imageUrl), 30000);
        message("billMessage", "Bill image downloaded. Open WhatsApp and attach the saved image.");
      }
    } catch (error) {
      if (error?.name !== "AbortError") {
        message("billMessage", "Could not share the bill image: " + (error?.message || "Please try again."), true);
      }
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  }
  $("linkInfoBtn").addEventListener("click",()=>message("linkInfo","Device linking is not enabled yet. Implement the secure Edge Function before sharing account access."));
  function resetForm(){ $("billForm").reset(); $("billDate").value=isoToday(); currentBillId=null; items=[]; addItem(); message("billMessage",""); updatePreview(); }
  function authError(e){return e?.message||"Something went wrong. Check your connection and Supabase setup.";}
  $("authForm").addEventListener("submit",async e=>{
    e.preventDefault(); if(!sb){message("authMessage","Set up config.js with your Supabase URL and public anon key first.",true);return;}
    const email=$("email").value.trim(), password=$("password").value;
    message("authMessage","Signing in…");
    const {data,error}=await sb.auth.signInWithPassword({email,password});
    if(error){message("authMessage",authError(error),true);return;} showApp(data.user);
  });
  $("signUpBtn").addEventListener("click",async()=>{
    if(!sb){message("authMessage","Set up config.js with your Supabase URL and public anon key first.",true);return;}
    const email=$("email").value.trim(), password=$("password").value, username=$("username").value.trim();
    if(!username){message("authMessage","Enter a username first.",true);return;}
    if(password.length<8){message("authMessage","Use a password with at least 8 characters.",true);return;}
    message("authMessage","Creating account…");
    const {data,error}=await sb.auth.signUp({email,password,options:{data:{username}}});
    if(error){message("authMessage",authError(error),true);return;}
    if(data.user){message("authMessage","Account created. If email confirmation is enabled, confirm your email, then sign in.");}
  });
  $("logoutBtn").addEventListener("click", async () => {
    if (sb) await sb.auth.signOut();
    currentUser = null;
    showAuth();
  });   $("billForm").addEventListener("submit", async e => {
    e.preventDefault();

    if (!sb || !currentUser) {
      message("billMessage", "Sign in and configure Supabase before saving bills.", true);
      return;
    }

    const validItems = items
      .filter(i => i.name.trim())
      .map(i => ({
        name: i.name.trim(),
        quantity: Number(i.qty) || 1,
        washing_rate: Number(i.wash) || 0,
        ironing_rate: Number(i.iron) || 0,
        dry_cleaning_rate: Number(i.dry) || 0,
        line_total: calcItem(i)
      }));

    if (!validItems.length) {
      message("billMessage", "Add at least one item name.", true);
      return;
    }
const billNumberText = $("billNumber").value.trim();

if (!/^\d+$/.test(billNumberText)) {
  message("billMessage", "Enter a valid numeric bill number.", true);
  return;
}

const billNumber = Number(billNumberText);

if (!Number.isSafeInteger(billNumber) || billNumber < 1) {
  message("billMessage", "Bill number must be a positive whole number.", true);
  return;
}
    const payload = {
      owner_id: currentUser.id,
      bill_number: billNumber,
      customer_name: $("customerName").value.trim(),
      customer_phone: $("customerPhone").value.trim(),
      bill_date: $("billDate").value,
      delivery_date: $("deliveryDate").value || null,
      payment_status: $("paymentStatus").value || "PAYMENT PENDING",
      notes: $("notes").value.trim(),
      items: validItems,
      total: getTotal()
    };

    message("billMessage", "Saving bill…");

    let result;

    if (currentBillId) {
      result = await sb.from("bills")
        .update(payload)
        .eq("id", currentBillId)
        .select()
        .single();
    } else {
      result = await sb.from("bills")
        .insert(payload)
        .select()
        .single();
    }

    if (result.error) {
      message("billMessage", authError(result.error), true);
      return;
    }

    currentBillId = result.data.id;
    const shareToken = result.data.share_token;

    message("billMessage", "Bill saved successfully.");
    await loadBills();
    updatePreview();

    const phone = $("customerPhone").value.trim();
    if (phone) {
      const shareToken = result.data.share_token;
      const billLink = shareToken
        ? window.location.origin + "/view-bill.html?token=" + shareToken
        : "";
      const smsText = encodeURIComponent(
        "Royal Laundry & Dry Cleaners\n" +
        "Your bill is ready!\n" +
        "Bill No: " + (result.data.bill_number || currentBillId) + "\n" +
        "Total: " + money(result.data.total) +
        (billLink ? "\nView your bill: " + billLink : "") +
        "\nThank you!"
      );
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
      pendingSmsLink = isIOS
        ? "sms:" + phone + "&body=" + smsText
        : "sms:" + phone + "?body=" + smsText;
      $("shareChoices").classList.remove("hidden");
      $("shareChoices").scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      pendingSmsLink = null;
      $("shareChoices").classList.add("hidden");
      message("billMessage", "Bill saved. Add a customer phone number to send it by SMS or WhatsApp.");
    }
  });                                 

  async function loadBills(){
    if(!sb||!currentUser){billsCache=[];renderSaved();return;}
    $("syncStatus").textContent=navigator.onLine?"Connected":"Offline";
    const {data,error}=await sb.from("bills").select("*").order("created_at",{ascending:false}).limit(500);
    if(error){message("billMessage","Could not load bills: "+error.message,true);return;}
    billsCache=data||[]; renderSaved();
  }

async function loadDressPhotos() {
  const grid = $("dressPhotosGrid");
  const status = $("dressPhotosMessage");
  if (!grid || !status) return;
  if (!sb || !currentUser) {
    grid.innerHTML = '<p class="muted">Sign in to view your private dress photos.</p>';
    status.textContent = "";
    return;
  }

  status.textContent = "Loading private dress photos…";
  grid.innerHTML = "";
  try {
    const bills = await fetchAllOwnedRows("bills");
    const photoEntries = [];
    const storage = sb.storage.from("private-bill-photos");

    for (let start = 0; start < bills.length; start += 6) {
      const batch = bills.slice(start, start + 6);
      const batchResults = await Promise.all(batch.map(async bill => {
        const prefix = currentUser.id + "/" + bill.id;
        const { data: files, error } = await storage.list(prefix, {
          limit: 100,
          sortBy: { column: "created_at", order: "asc" }
        });
        if (error) throw error;
        const imageFiles = (files || []).filter(file => file.name && !file.name.endsWith("/"));
        return Promise.all(imageFiles.map(async file => {
          const path = prefix + "/" + file.name;
          const { data, error: signError } = await storage.createSignedUrl(path, 3600);
          if (signError) return null;
          return {
            url: data.signedUrl,
            billNumber: bill.bill_number || "—",
            billId: bill.id
          };
        }));
      }));
      batchResults.flat().forEach(photo => { if (photo) photoEntries.push(photo); });
    }

    if (!photoEntries.length) {
      grid.innerHTML = '<p class="muted">No dress photos have been uploaded yet. Add photos from Saved Bills and they will appear here.</p>';
      status.textContent = "0 photos";
      return;
    }

    grid.innerHTML = photoEntries.map(photo => `
      <figure class="dress-photo-card">
        <button type="button" class="dress-photo-open" data-dress-photo-url="${safe(photo.url)}" data-dress-photo-bill="${safe(photo.billNumber)}" aria-label="View dress photo for bill number ${safe(photo.billNumber)}">
          <img src="${safe(photo.url)}" alt="Private dress photo for bill number ${safe(photo.billNumber)}" loading="lazy">
        </button>
        <figcaption>Bill No. ${safe(photo.billNumber)}</figcaption>
      </figure>
    `).join("");

    grid.querySelectorAll("[data-dress-photo-url]").forEach(button => {
      button.addEventListener("click", () => {
        const viewer = $("billPhotoViewer");
        const image = $("billPhotoViewerImage");
        if (!viewer || !image) return;
        image.src = button.dataset.dressPhotoUrl;
        const caption = $("billPhotoViewerCaption");
        if (caption) caption.textContent = "Bill No. " + button.dataset.dressPhotoBill;
        viewer.classList.remove("hidden");
        viewer.setAttribute("aria-hidden", "false");
        document.body.classList.add("photo-viewer-open");
      });
    });
    status.textContent = photoEntries.length + (photoEntries.length === 1 ? " photo" : " photos");
  } catch (error) {
    grid.innerHTML = '<p class="muted">Could not load dress photos: ' + safe(error?.message || "Please try again.") + '</p>';
    status.textContent = "Unable to load photos.";
  }
}

 async function loadBillPhotoGallery(billId) {
  const gallery = $("savedBills").querySelector(`[data-photo-gallery="${CSS.escape(String(billId))}"]`);
  if (!gallery || !currentUser || !sb) return;
  gallery.innerHTML = '<p class="muted">Loading private photos…</p>';
  const prefix = currentUser.id + "/" + billId;
  const { data: files, error } = await sb.storage.from("private-bill-photos")
    .list(prefix, { limit: 100, sortBy: { column: "created_at", order: "asc" } });
  if (error) { gallery.innerHTML = '<p class="muted">Could not load photos: ' + safe(error.message) + '</p>'; return; }
  const photos = (files || []).filter(file => file.name && !file.name.endsWith("/"));
  if (!photos.length) { gallery.innerHTML = '<p class="muted">No photos added to this bill yet.</p>'; return; }
  const signed = await Promise.all(photos.map(async file => {
    const path = prefix + "/" + file.name;
    const { data, error: signError } = await sb.storage.from("private-bill-photos").createSignedUrl(path, 3600);
    return signError ? null : { path, url: data.signedUrl };
  }));
  gallery.innerHTML = signed.filter(Boolean).map(photo => `
    <figure class="bill-photo-item">
      <button type="button" class="bill-photo-open" data-photo-full="${safe(photo.url)}" aria-label="View photo in full screen">
        <img src="${safe(photo.url)}" alt="Private clothing reference photo" loading="lazy">
        <span>Tap to view full size</span>
      </button>
      <button type="button" class="secondary" data-photo-delete="${safe(billId)}" data-photo-path="${safe(photo.path)}">Delete photo</button>
    </figure>
  `).join("") || '<p class="muted">Photos could not be displayed.</p>';
  gallery.querySelectorAll("[data-photo-full]").forEach(button => {
    button.addEventListener("click", () => {
      const viewer = $("billPhotoViewer");
      const image = $("billPhotoViewerImage");
      if (!viewer || !image) return;
      image.src = button.dataset.photoFull;
      viewer.classList.remove("hidden");
      viewer.setAttribute("aria-hidden", "false");
      document.body.classList.add("photo-viewer-open");
    });
  });
  gallery.querySelectorAll("[data-photo-delete]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      const { error: deleteError } = await sb.storage.from("private-bill-photos").remove([button.dataset.photoPath]);
      if (deleteError) {
        button.disabled = false;
        const status = $("savedBills").querySelector(`[data-photo-status="${CSS.escape(String(billId))}"]`);
        if (status) status.textContent = "Could not delete photo: " + deleteError.message;
        return;
      }
      await loadBillPhotoGallery(billId);
    });
  });
}

async function uploadBillPhotos(billId, input) {
  const status = $("savedBills").querySelector(`[data-photo-status="${CSS.escape(String(billId))}"]`);
  const files = Array.from(input.files || []);
  input.value = "";
  if (!files.length || !currentUser || !sb) return;
  let uploaded = 0;
  for (const file of files) {
    const extByType = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/gif": "gif" };
    const extByName = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif", gif: "image/gif" };
    const extensionFromName = (file.name.split(".").pop() || "").toLowerCase();
    const extension = extByType[file.type] || (extByName[extensionFromName] ? extensionFromName : "");
    const contentType = file.type.startsWith("image/") ? file.type : extByName[extension];
    if (!contentType || !extension) { if (status) status.textContent = "Please choose a JPG, PNG, WebP, HEIC, HEIF or GIF image."; continue; }
    if (file.size > 10 * 1024 * 1024) { if (status) status.textContent = file.name + " is over the 10 MB limit."; continue; }
    if (status) status.textContent = "Uploading " + file.name + "…";
    const path = currentUser.id + "/" + billId + "/" + crypto.randomUUID() + "." + extension;
    const { error } = await sb.storage.from("private-bill-photos").upload(path, file, { contentType, upsert: false, cacheControl: "3600" });
    if (error) { if (status) status.textContent = "Upload failed: " + error.message; }
    else uploaded++;
  }
  if (status && uploaded) status.textContent = uploaded + " photo(s) saved privately.";
  const gallery = $("savedBills").querySelector(`[data-photo-gallery="${CSS.escape(String(billId))}"]`);
  if (gallery) gallery.classList.remove("hidden");
  await loadBillPhotoGallery(billId);
}

 function renderSaved() {
  const query = ($("searchBills").value || "").toLowerCase();

  const matches = billsCache.filter(b =>
    [b.bill_number, b.customer_name, b.customer_phone, b.bill_date]
      .some(v => String(v || "").toLowerCase().includes(query))
  );

  $("savedBills").innerHTML = matches.length
    ? matches.map(b => `
        <article class="bill-card">
          <div>
            <strong>Bill #${safe(b.bill_number || "—")} · ${safe(b.customer_name)}</strong>
            <p class="muted">${safe(b.bill_date)} · ${safe(b.customer_phone || "No phone")}</p>
            <p><span class="payment-status ${b.payment_status === "PAID" ? "paid" : "pending"}">${safe(b.payment_status === "PAID" ? "PAID" : "PAYMENT PENDING")}</span></p>
            ${b.notified_at ? '<p><span class="payment-status paid">NOTIFIED</span></p>' : ""}
            <strong>${money(b.total)}</strong>
          </div>
          <div class="actions">
            <button type="button" data-open="${safe(b.id)}">Open</button>
            <button type="button" class="secondary" data-call="${safe(b.id)}" ${String(b.customer_phone || "").trim() ? "" : "disabled"}>Call</button>
            <button type="button" class="secondary" data-print="${safe(b.id)}">Print</button>
            <button type="button" class="secondary" data-notify="${safe(b.id)}">Notify: Order Ready</button>
            ${b.notified_at ? "" : `<button type="button" class="secondary" data-manual-notified="${safe(b.id)}">Mark as Notified</button>`}
          </div>
          <div class="actions bill-photo-actions">
            <input class="bill-photo-input" type="file" accept="image/*,.heic,.heif" multiple aria-label="Add photos to bill ${safe(b.bill_number)}" data-photo-input="${safe(b.id)}">
            <button type="button" class="secondary" data-photo-view="${safe(b.id)}">View photos</button>
          </div>
          <div class="bill-photo-gallery hidden" data-photo-gallery="${safe(b.id)}"></div>
          <p class="muted bill-photo-status" data-photo-status="${safe(b.id)}" aria-live="polite"></p>
          <div class="ready-notice hidden" data-ready-panel="${safe(b.id)}">
            <p><strong>Order-ready message</strong></p>
            <p class="muted" data-ready-message="${safe(b.id)}"></p>
            <div class="actions">
              <button type="button" data-ready-sms="${safe(b.id)}">Send by SMS</button>
              <button type="button" class="whatsapp-button" data-ready-whatsapp="${safe(b.id)}">WhatsApp</button>
              <button type="button" class="whatsapp-button" data-ready-whatsapp-business="${safe(b.id)}">WhatsApp Business</button>
              <button type="button" class="secondary" data-ready-close="${safe(b.id)}">Cancel</button>
            </div>
          </div>
        </article>
      `).join("")
    : '<p class="muted">No matching bills found.</p>';

  $("savedBills").querySelectorAll("[data-photo-input]").forEach(input => {
    input.addEventListener("change", () => {
      uploadBillPhotos(input.dataset.photoInput, input).catch(error => {
        const status = $("savedBills").querySelector(`[data-photo-status="${CSS.escape(String(input.dataset.photoInput))}"]`);
        if (status) status.textContent = "Could not upload photos: " + error.message;
      });
    });
  });
  $("savedBills").querySelectorAll("[data-photo-view]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const gallery = $("savedBills").querySelector(`[data-photo-gallery="${CSS.escape(String(btn.dataset.photoView))}"]`);
      if (!gallery) return;
      const opening = gallery.classList.contains("hidden");
      gallery.classList.toggle("hidden", !opening);
      btn.textContent = opening ? "Hide photos" : "View photos";
      if (opening) await loadBillPhotoGallery(btn.dataset.photoView);
    });
  });

  $("savedBills").querySelectorAll("[data-open]").forEach(btn => {
    btn.addEventListener("click", () => openBill(btn.dataset.open));
  });

  $("savedBills").querySelectorAll("[data-call]").forEach(btn => {
    btn.addEventListener("click", () => {
      const bill = billsCache.find(b => String(b.id) === String(btn.dataset.call));
      const phone = String(bill?.customer_phone || "").trim().replace(/[^0-9+]/g, "");
      if (!phone) return;
      window.location.href = "tel:" + phone;
    });
  });

  $("savedBills").querySelectorAll("[data-print]").forEach(btn => {
    btn.addEventListener("click", () => {
      const bill = billsCache.find(b => b.id === btn.dataset.print);
      if (!bill) return;

      openBill(bill.id);
      updatePreview();
      setTimeout(() => window.print(), 500);
    });
  });

  $("savedBills").querySelectorAll("[data-notify]").forEach(btn => {
    btn.addEventListener("click", () => {
      const bill = billsCache.find(b => String(b.id) === String(btn.dataset.notify));
      if (!bill) return;
      const panel = $("savedBills").querySelector(`[data-ready-panel="${CSS.escape(String(bill.id))}"]`);
      const preview = $("savedBills").querySelector(`[data-ready-message="${CSS.escape(String(bill.id))}"]`);
      if (!panel || !preview) return;
      const customer = String(bill.customer_name || "Customer").trim();
      const messageText =
        "Hello " + customer + "! Your laundry order (Bill No: " +
        (bill.bill_number || "—") +
        ") is ready for collection. You can collect your clothes from Royal Laundry & Dry Cleaners at your convenience. Thank you for choosing us!";
      preview.textContent = messageText;
      panel.classList.remove("hidden");
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });

  $("savedBills").querySelectorAll("[data-manual-notified]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const bill = billsCache.find(b => String(b.id) === String(btn.dataset.manualNotified));
      if (!bill || bill.notified_at) return;
      btn.disabled = true;
      btn.textContent = "Saving…";
      try {
        await markBillNotified(bill);
      } catch (error) {
        btn.disabled = false;
        btn.textContent = "Mark as Notified";
        console.error("Could not manually mark bill notified:", error);
      }
    });
  });

  $("savedBills").querySelectorAll("[data-ready-sms]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const bill = billsCache.find(b => String(b.id) === String(btn.dataset.readySms));
      if (!bill || !bill.customer_phone) {
        alert("This bill does not have a customer phone number.");
        return;
      }
      await markBillNotified(bill);
      const phone = String(bill.customer_phone).trim();
      const text = encodeURIComponent(
        "Hello " + (bill.customer_name || "Customer") +
        "! Your laundry order (Bill No: " + (bill.bill_number || "—") +
        ") is ready for collection. You can collect your clothes from Royal Laundry & Dry Cleaners at your convenience. Thank you for choosing us!"
      );
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
      window.location.href = isIOS
        ? "sms:" + phone + "&body=" + text
        : "sms:" + phone + "?body=" + text;
    });
  });

  async function markBillNotified(bill) {
    if (!bill || bill.notified_at || !sb || !currentUser) return;
    const notifiedAt = new Date().toISOString();
    const { error } = await sb.from("bills")
      .update({ notified_at: notifiedAt })
      .eq("id", bill.id)
      .eq("owner_id", currentUser.id);
    if (error) {
      message("billMessage", "Could not save the notification status: " + error.message, true);
      throw error;
    }
    bill.notified_at = notifiedAt;
    renderSaved();
  }

  async function openWhatsAppMessage(bill, business = false) {
    if (!bill || !bill.customer_phone) {
      alert("This bill does not have a customer phone number.");
      return;
    }
    await markBillNotified(bill);
    let phone = String(bill.customer_phone).replace(/\D/g, "");
    if (phone.startsWith("0") && phone.length === 11) phone = "91" + phone.slice(1);
    else if (phone.length === 10) phone = "91" + phone;
    const text =
      "Hello " + (bill.customer_name || "Customer") +
      "! Your laundry order (Bill No: " + (bill.bill_number || "—") +
      ") is ready for collection. You can collect your clothes from Royal Laundry & Dry Cleaners at your convenience. Thank you for choosing us!";
    const encodedText = encodeURIComponent(text);
    const universalLink = "https://wa.me/" + phone + "?text=" + encodedText;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const isAndroid = /Android/i.test(navigator.userAgent);
    let appLink;

    if (isAndroid) {
      const packageName = business ? "com.whatsapp.w4b" : "com.whatsapp";
      const fallbackUrl = business
        ? "https://play.google.com/store/apps/details?id=com.whatsapp.w4b"
        : universalLink;
      appLink = "intent://send?phone=" + phone + "&text=" + encodedText +
        "#Intent;scheme=whatsapp;package=" + packageName +
        ";S.browser_fallback_url=" + encodeURIComponent(fallbackUrl) + ";end";
      // Android resolves the explicit package. If it is missing, Chrome opens
      // the Play Store listing instead of silently routing to regular WhatsApp.
      window.location.href = appLink;
      return;
    } else if (isIOS) {
      // Use the Business-specific scheme so this action never deliberately
      // falls through to the personal WhatsApp app. If it cannot open,
      // send the user to the official App Store listing.
      appLink = (business ? "whatsapp-business://" : "whatsapp-consumer://") +
        "send?phone=" + phone + "&text=" + encodedText;
    } else {
      appLink = universalLink;
    }

    if (appLink === universalLink) {
      window.location.href = universalLink;
      return;
    }

    const fallbackUrl = isIOS && business
      ? "https://apps.apple.com/app/whatsapp-business/id1386412985"
      : universalLink;
    let returnedToPage = true;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") returnedToPage = false;
    };
    document.addEventListener("visibilitychange", onVisibilityChange, { once: true });
    window.location.href = appLink;
    setTimeout(() => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (returnedToPage && document.visibilityState === "visible") {
        window.location.href = fallbackUrl;
      }
    }, 1400);
  }

  $("savedBills").querySelectorAll("[data-ready-whatsapp]").forEach(btn => {
    btn.addEventListener("click", () => {
      const bill = billsCache.find(b => String(b.id) === String(btn.dataset.readyWhatsapp));
      openWhatsAppMessage(bill, false).catch(error => console.error("Could not mark bill notified:", error));
    });
  });

  $("savedBills").querySelectorAll("[data-ready-whatsapp-business]").forEach(btn => {
    btn.addEventListener("click", () => {
      const bill = billsCache.find(b => String(b.id) === String(btn.dataset.readyWhatsappBusiness));
      openWhatsAppMessage(bill, true).catch(error => console.error("Could not mark bill notified:", error));
    });
  });

  $("savedBills").querySelectorAll("[data-ready-close]").forEach(btn => {
    btn.addEventListener("click", () => {
      const panel = $("savedBills").querySelector(`[data-ready-panel="${CSS.escape(String(btn.dataset.readyClose))}"]`);
      panel?.classList.add("hidden");
    });
  });
}
  $("searchBills").addEventListener("input",renderSaved);
 function openBill(id) {
  const bill = billsCache.find(b => String(b.id) === String(id));
  if (!bill) {
    console.error("Saved bill not found:", id);
    return;
  }

  currentBillId = bill.id;

  // Always display the human-readable bill number, never the UUID.
$("billNumber").value = /^\d+$/.test(String(bill.bill_number ?? ""))
  ? String(bill.bill_number)
  : "";
  $("customerName").value = bill.customer_name || "";
  $("customerPhone").value = bill.customer_phone || "";
  $("billDate").value = bill.bill_date || isoToday();
  $("deliveryDate").value = bill.delivery_date || "";
   $("paymentStatus").value = bill.payment_status || "PAYMENT PENDING";
  $("notes").value = bill.notes || "";

  items = (bill.items || []).map((item, index) => ({
    id: String(index) + Math.random(),
    name: item.name || "",
    qty: item.quantity || 1,
    wash: item.washing_rate || 0,
    iron: item.ironing_rate || 0,
    dry: item.dry_cleaning_rate || 0
  }));

  renderItems();
  setPage("new");
  updatePreview();
}
  window.addEventListener("online",()=>{$("syncStatus").textContent="Online";loadBills();});
  window.addEventListener("offline",()=>{$("syncStatus").textContent="Offline";});
  if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(()=>{}));
  if(sb){sb.auth.getSession().then(({data})=>data.session?showApp(data.session.user):showAuth());}
  else {showAuth();message("authMessage","Demo source loaded. Configure Supabase to enable account login and cloud saving.");}
  addItem();
  
  // TOTAL PAYMENTS
  function updatePaymentFilterVisibility() {
    const period = $("paymentPeriodFilter").value;
    $("paymentYearWrap").classList.toggle("hidden", period !== "year");
    $("paymentMonthWrap").classList.toggle("hidden", period !== "month");
    $("paymentDateWrap").classList.toggle("hidden", period !== "date");
  }

  function renderTotalPayments(rows) {
    const period = $("paymentPeriodFilter").value;
    const type = $("paymentTypeFilter").value;
    const year = $("paymentYear").value;
    const month = $("paymentMonth").value;
    const date = $("paymentDate").value;
    const filtered = rows.filter(b => {
      const billDate = String(b.bill_date || "");
      if (period === "year") return billDate.startsWith(year);
      if (period === "month") return billDate.startsWith(month);
      if (period === "date") return billDate === date;
      return true;
    });

    const paidBills = filtered.filter(b => b.payment_status === "PAID");
    const pendingBills = filtered.filter(b => b.payment_status !== "PAID");
    const paid = paidBills.reduce((sum, b) => sum + Number(b.total || 0), 0);
    const pending = pendingBills.reduce((sum, b) => sum + Number(b.total || 0), 0);
    const all = paid + pending;
    const selected = type === "PAID" ? paid : type === "PENDING" ? pending : all;
    const selectedLabel = type === "PAID" ? "Paid" : type === "PENDING" ? "Payment Pending" : "All Payments";

    $("selectedPaymentLabel").textContent = selectedLabel;
    $("selectedPaymentTotal").textContent = money(selected);
    $("totalPaidAmount").textContent = money(paid);
    $("totalPendingAmount").textContent = money(pending);
    $("totalAllAmount").textContent = money(all);
    $("totalPaidCount").textContent = paidBills.length + (paidBills.length === 1 ? " bill" : " bills");
    $("totalPendingCount").textContent = pendingBills.length + (pendingBills.length === 1 ? " bill" : " bills");
    $("totalAllCount").textContent = filtered.length + (filtered.length === 1 ? " bill" : " bills");
    $("paymentPeriodLabel").textContent =
      period === "year" ? "Year " + year :
      period === "month" ? month :
      period === "date" ? date : "Overall · All dates";
  }

  async function loadTotalPayments() {
    if (!sb || !currentUser) {
      message("totalPaymentsMessage", "Please sign in to view total payments.", true);
      return;
    }
    message("totalPaymentsMessage", "Loading payment totals…");
    const allBills = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await sb.from("bills")
        .select("total,payment_status,bill_date")
        .eq("owner_id", currentUser.id)
        .order("bill_date", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) {
        message("totalPaymentsMessage", "Could not load payment totals: " + error.message, true);
        return;
      }
      allBills.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    renderTotalPayments(allBills);
    message("totalPaymentsMessage", allBills.length + (allBills.length === 1 ? " bill included." : " bills included."));
  }

  $("paymentTypeFilter").addEventListener("change", loadTotalPayments);
  $("paymentPeriodFilter").addEventListener("change", () => {
    updatePaymentFilterVisibility();
    loadTotalPayments();
  });
  ["paymentYear", "paymentMonth", "paymentDate"].forEach(id => {
    $(id).addEventListener("change", loadTotalPayments);
  });
  $("paymentYear").value = String(new Date().getFullYear());
  $("paymentMonth").value = isoToday().slice(0, 7);
  $("paymentDate").value = isoToday();
  updatePaymentFilterVisibility();

  // CLOTHES COLLECTION — independent of payment status
  function renderCollectionBills() {
    const searchQuery = ($("collectionSearch").value || "").trim().toLowerCase();
    const rows = collectionBillsCache.filter(b => {
      const statusMatches = collectionFilter === "pending" ? !b.clothes_collected :
        collectionFilter === "collected" ? !!b.clothes_collected : true;
      const searchMatches = !searchQuery || [
        b.bill_number, b.customer_name, b.customer_phone
      ].some(value => String(value || "").toLowerCase().includes(searchQuery));
      return statusMatches && searchMatches;
    }).sort((a, b) => {
      const difference = Number(a.bill_number || 0) - Number(b.bill_number || 0);
      return collectionSort === "descending" ? -difference : difference;
    });

    const pendingCount = collectionBillsCache.filter(b => !b.clothes_collected).length;
    const collectedCount = collectionBillsCache.length - pendingCount;
    $("collectionSummary").textContent =
      pendingCount + " awaiting collection · " + collectedCount + " collected · " +
      collectionBillsCache.length + " total bills";

    document.querySelectorAll("[data-collection-filter]").forEach(button =>
      button.classList.toggle("active", button.dataset.collectionFilter === collectionFilter)
    );

    $("collectionBills").innerHTML = rows.length ? rows.map(b => `
      <article class="bill-card collection-card">
        <div class="collection-details">
          <strong>Bill #${safe(b.bill_number || "—")} · ${safe(b.customer_name || "Customer")}</strong>
          <p class="muted">${safe(b.bill_date || "—")} · ${safe(b.customer_phone || "No phone")}</p>
          <p class="muted">Delivery: ${safe(b.delivery_date || "Not specified")} · ${money(b.total)}</p>
          <p><span class="payment-status ${b.payment_status === "PAID" ? "paid" : "pending"}">${safe(b.payment_status === "PAID" ? "PAID" : "PAYMENT PENDING")}</span></p>
        </div>
        <label class="collection-check">
          <input type="checkbox" data-collection-toggle="${safe(b.id)}" ${b.clothes_collected ? "checked" : ""}>
          <span>${b.clothes_collected ? "Collected" : "Mark as collected"}</span>
        </label>
      </article>
    `).join("") : (searchQuery
      ? '<p class="muted">No matching bills found.</p>'
      : '<p class="muted">No bills in this collection section.</p>');

    $("collectionBills").querySelectorAll("[data-collection-toggle]").forEach(input => {
      input.addEventListener("change", () => updateClothesCollection(input.dataset.collectionToggle, input.checked, input));
    });
  }

  async function loadCollectionBills() {
    if (!sb || !currentUser) {
      message("collectionMessage", "Please sign in to view clothes collection.", true);
      return;
    }
    message("collectionMessage", "Loading collection records…");
    const allBills = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await sb.from("bills")
        .select("id,bill_number,customer_name,customer_phone,bill_date,delivery_date,total,payment_status,clothes_collected,collection_auto_paid")
        .eq("owner_id", currentUser.id)
        .order("bill_date", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) {
        message("collectionMessage", "Could not load collection records: " + error.message, true);
        return;
      }
      allBills.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    collectionBillsCache = allBills;
    renderCollectionBills();
    message("collectionMessage", allBills.length + (allBills.length === 1 ? " bill loaded." : " bills loaded."));
  }

  async function updateClothesCollection(id, collected, input) {
    const bill = collectionBillsCache.find(b => String(b.id) === String(id));
    if (!bill) return;
    input.disabled = true;
    message("collectionMessage", collected
      ? "Marking clothes as collected…"
      : "Updating collection status…");
    // The database trigger changes payment_status and paid_at atomically.
    const { data, error } = await sb.from("bills")
      .update({ clothes_collected: collected })
      .eq("id", id)
      .eq("owner_id", currentUser.id)
      .select("id,clothes_collected,payment_status,paid_at,collection_auto_paid")
      .single();
    if (error || !data) {
      input.checked = !!bill.clothes_collected;
      input.disabled = false;
      message("collectionMessage", "Could not update collection status: " + (error?.message || "Bill not found."), true);
      return;
    }
    const paymentChanged = data.payment_status !== bill.payment_status;
    bill.clothes_collected = !!data.clothes_collected;
    bill.payment_status = data.payment_status;
    bill.paid_at = data.paid_at;
    bill.collection_auto_paid = !!data.collection_auto_paid;
    renderCollectionBills();
    message("collectionMessage", collected
      ? (paymentChanged ? "Marked as collected ✓ Payment status changed to PAID." : "Marked as collected ✓")
      : (paymentChanged ? "Marked as awaiting collection ✓ Payment status returned to PAYMENT PENDING." : "Marked as awaiting collection ✓ Payment status unchanged."));
  }

  $("collectionSearch").addEventListener("input", renderCollectionBills);
  $("collectionSort").addEventListener("change", () => {
    collectionSort = $("collectionSort").value === "descending" ? "descending" : "ascending";
    renderCollectionBills();
  });

  document.querySelectorAll("[data-collection-filter]").forEach(button => {
    button.addEventListener("click", () => {
      collectionFilter = button.dataset.collectionFilter;
      renderCollectionBills();
    });
  });

  // QUICK CALCULATOR — independent of saved bill and payment data
  let calcDisplay = "0";
  let calcStored = null;
  let calcOperator = null;
  let calcWaitingForOperand = false;
  let calcExpression = "";

  function formatCalculatorValue(value) {
    if (!Number.isFinite(value)) return "Error";
    const rounded = Number(value.toPrecision(11));
    return new Intl.NumberFormat("en-IN", {
      maximumFractionDigits: 8,
      useGrouping: true
    }).format(rounded);
  }

  function updateCalculatorDisplay() {
    $("calculatorValue").textContent = formatCalculatorValue(Number(calcDisplay));
    $("calculatorExpression").textContent = calcExpression || "Ready";
  }

  function calculatorInputDigit(digit) {
    if (calcWaitingForOperand || calcDisplay === "0" || calcDisplay === "Error") {
      calcDisplay = digit;
      calcWaitingForOperand = false;
    } else if (calcDisplay.replace("-", "").length < 13) {
      calcDisplay += digit;
    }
    updateCalculatorDisplay();
  }

  function calculatorChooseOperator(operator) {
    const value = Number(calcDisplay);
    if (!Number.isFinite(value)) return;
    if (calcOperator && !calcWaitingForOperand) calculatorCompute();
    calcStored = Number(calcDisplay);
    calcOperator = operator;
    calcWaitingForOperand = true;
    calcExpression = formatCalculatorValue(calcStored) + " " + operator;
    updateCalculatorDisplay();
  }

  function calculatorCompute() {
    if (!calcOperator || calcStored === null || calcDisplay === "Error") return;
    const current = Number(calcDisplay);
    let result;
    if (calcOperator === "+") result = calcStored + current;
    else if (calcOperator === "−") result = calcStored - current;
    else if (calcOperator === "×") result = calcStored * current;
    else if (calcOperator === "÷") result = current === 0 ? NaN : calcStored / current;
    calcExpression = formatCalculatorValue(calcStored) + " " + calcOperator + " " +
      formatCalculatorValue(current) + " =";
    calcDisplay = Number.isFinite(result) ? String(Number(result.toPrecision(11))) : "Error";
    calcStored = null;
    calcOperator = null;
    calcWaitingForOperand = true;
    updateCalculatorDisplay();
  }

  function calculatorAction(action, value) {
    if (action === "digit") calculatorInputDigit(value);
    else if (action === "decimal") {
      if (calcWaitingForOperand || calcDisplay === "Error") {
        calcDisplay = "0.";
        calcWaitingForOperand = false;
      } else if (!calcDisplay.includes(".")) calcDisplay += ".";
      updateCalculatorDisplay();
    } else if (action === "operator") calculatorChooseOperator(value);
    else if (action === "equals") calculatorCompute();
    else if (action === "clear") {
      calcDisplay = "0"; calcStored = null; calcOperator = null;
      calcWaitingForOperand = false; calcExpression = "";
      updateCalculatorDisplay();
    } else if (action === "sign" && calcDisplay !== "Error") {
      calcDisplay = String(-Number(calcDisplay));
      updateCalculatorDisplay();
    } else if (action === "percent" && calcDisplay !== "Error") {
      calcDisplay = String(Number(calcDisplay) / 100);
      updateCalculatorDisplay();
    } else if (action === "backspace" && !calcWaitingForOperand) {
      calcDisplay = calcDisplay.length <= 1 || (calcDisplay.length === 2 && calcDisplay.startsWith("-"))
        ? "0" : calcDisplay.slice(0, -1);
      updateCalculatorDisplay();
    }
  }

  document.querySelectorAll("[data-calc]").forEach(button => {
    button.addEventListener("click", () =>
      calculatorAction(button.dataset.calc, button.dataset.value)
    );
  });
  document.addEventListener("keydown", event => {
    const page = $("totalPaymentsPage");
    if (!page || page.classList.contains("hidden") || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    if (/^\d$/.test(event.key)) calculatorAction("digit", event.key);
    else if (event.key === ".") calculatorAction("decimal");
    else if (event.key === "+") calculatorAction("operator", "+");
    else if (event.key === "-") calculatorAction("operator", "−");
    else if (event.key === "*") calculatorAction("operator", "×");
    else if (event.key === "/") { event.preventDefault(); calculatorAction("operator", "÷"); }
    else if (event.key === "Enter" || event.key === "=") { event.preventDefault(); calculatorAction("equals"); }
    else if (event.key === "Backspace") calculatorAction("backspace");
    else if (event.key === "Escape") calculatorAction("clear");
    else if (event.key === "%") calculatorAction("percent");
  });
  updateCalculatorDisplay();

  // JOURNAL & EXPENSES
  async function loadJournal() {
    if (!sb || !currentUser) {
      message("expenseMessage", "Please sign in to use the Journal.", true);
      return;
    }

    const day = $("journalDate").value || isoToday();
    const month = $("ledgerMonth").value || day.slice(0, 7);
    const monthStart = month + "-01";
    const lastDay = new Date(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)),
      0
    ).getDate();
    const monthEnd = month + "-" + String(lastDay).padStart(2, "0");

    const [dayBills, dayExpenses, monthBills, monthExpenses] =
      await Promise.all([
        sb.from("bills").select("total,paid_at")
          .eq("owner_id", currentUser.id).eq("payment_status", "PAID").eq("paid_at", day),
        sb.from("expenses").select("amount,expense_date")
          .eq("owner_id", currentUser.id).eq("expense_date", day),
        sb.from("bills").select("total,paid_at")
          .eq("owner_id", currentUser.id).eq("payment_status", "PAID")
          .gte("paid_at", monthStart).lte("paid_at", monthEnd),
        sb.from("expenses").select("amount,expense_date,category,description,payment_method")
          .eq("owner_id", currentUser.id)
          .gte("expense_date", monthStart).lte("expense_date", monthEnd)
      ]);

    const error = dayBills.error || dayExpenses.error ||
      monthBills.error || monthExpenses.error;

    if (error) {
      message("expenseMessage", "Could not load journal: " + error.message, true);
      return;
    }

    const income = (dayBills.data || []).reduce((s, b) => s + Number(b.total || 0), 0);
    const expenses = (dayExpenses.data || []).reduce((s, e) => s + Number(e.amount || 0), 0);

    $("journalIncome").textContent = money(income);
    $("journalExpenses").textContent = money(expenses);
    $("journalProfit").textContent = money(income - expenses);

    const monthlyIncome = (monthBills.data || []).reduce((s, b) => s + Number(b.total || 0), 0);
    const monthlyExpenses = (monthExpenses.data || []).reduce((s, e) => s + Number(e.amount || 0), 0);

    $("ledgerSummary").textContent =
      "Bill income: " + money(monthlyIncome) +
      " | Expenses: " + money(monthlyExpenses) +
      " | Balance: " + money(monthlyIncome - monthlyExpenses);

    const rows = [
      ...(monthBills.data || []).map(b => ({
        date: b.paid_at, type: "Bill income",
        description: "Laundry bill", amount: Number(b.total || 0)
      })),
      ...(monthExpenses.data || []).map(e => ({
        date: e.expense_date, type: "Expense",
        description: (e.category || "") + " " + (e.description || ""),
        amount: -Number(e.amount || 0)
      }))
    ].sort((a, b) => b.date.localeCompare(a.date));

    $("ledgerBody").innerHTML = rows.length
      ? rows.map(r => `<tr>
          <td>${safe(r.date)}</td>
          <td>${safe(r.type)}</td>
          <td>${safe(r.description)}</td>
          <td>${money(r.amount)}</td>
        </tr>`).join("")
      : '<tr><td colspan="4">No entries for this month.</td></tr>';
  }

  $("expenseForm").addEventListener("submit", async e => {
    e.preventDefault();

    if (!sb || !currentUser) {
      message("expenseMessage", "Please sign in first.", true);
      return;
    }

    const amount = Number($("expenseAmount").value);

    if (!amount || amount <= 0) {
      message("expenseMessage", "Enter an amount greater than zero.", true);
      return;
    }

    message("expenseMessage", "Saving expense...");

    const { error } = await sb.from("expenses").insert({
      owner_id: currentUser.id,
      expense_date: $("expenseDate").value || isoToday(),
      category: $("expenseCategory").value,
      description: $("expenseDescription").value.trim(),
      amount,
      payment_method: $("expensePayment").value
    });

    if (error) {
      message("expenseMessage", "Could not save: " + error.message, true);
      return;
    }

    $("expenseForm").reset();
  $("expenseDate").value = isoToday();
    message("expenseMessage", "Expense saved successfully.");
    await loadJournal();
  });

  // BUSINESS DASHBOARD — read-only totals from this account's bills and expenses.
  function dashboardMonthLabel(monthKey) {
    const [year, month] = monthKey.split("-").map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  }

  function buildDashboardMonths(bills, expenses) {
    const now = new Date();
    const months = [];
    for (let offset = 5; offset >= 0; offset--) {
      const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
      months.push({ key, label: dashboardMonthLabel(key), income: 0, expenses: 0 });
    }
    const byMonth = new Map(months.map(month => [month.key, month]));
    bills.forEach(bill => {
      if (bill.payment_status !== "PAID") return;
      const date = String(bill.paid_at || bill.bill_date || "");
      const month = byMonth.get(date.slice(0, 7));
      if (month) month.income += Number(bill.total || 0);
    });
    expenses.forEach(expense => {
      const month = byMonth.get(String(expense.expense_date || "").slice(0, 7));
      if (month) month.expenses += Number(expense.amount || 0);
    });
    return months.map(month => ({ ...month, balance: month.income - month.expenses }));
  }

  async function loadBusinessDashboard() {
    if (!sb || !currentUser) {
      message("dashboardMessage", "Please sign in to view your business dashboard.", true);
      return;
    }
    message("dashboardMessage", "Loading your business overview…");
    const [billsResult, expensesResult] = await Promise.allSettled([
      fetchAllOwnedRows("bills"),
      fetchAllOwnedRows("expenses")
    ]);
    if (billsResult.status === "rejected" || expensesResult.status === "rejected") {
      const error = billsResult.status === "rejected" ? billsResult.reason : expensesResult.reason;
      message("dashboardMessage", "Could not load dashboard: " + (error?.message || "Please try again."), true);
      return;
    }
    const bills = billsResult.value;
    const expenses = expensesResult.value;
    const received = bills.filter(bill => bill.payment_status === "PAID")
      .reduce((sum, bill) => sum + Number(bill.total || 0), 0);
    const pending = bills.filter(bill => bill.payment_status !== "PAID")
      .reduce((sum, bill) => sum + Number(bill.total || 0), 0);
    const expenseTotal = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    const profit = received - expenseTotal;
    $("dashboardReceived").textContent = money(received);
    $("dashboardPending").textContent = money(pending);
    $("dashboardExpenses").textContent = money(expenseTotal);
    $("dashboardProfit").textContent = money(profit);
    $("dashboardReceivedCount").textContent = bills.filter(bill => bill.payment_status === "PAID").length + " paid bills";
    $("dashboardPendingCount").textContent = bills.filter(bill => bill.payment_status !== "PAID").length + " pending bills";
    $("dashboardExpenseCount").textContent = expenses.length + (expenses.length === 1 ? " expense record" : " expense records");
    $("dashboardProfitNote").textContent = "Received payments minus recorded expenses";
    const months = buildDashboardMonths(bills, expenses);
    const maximum = Math.max(1, ...months.flatMap(month => [month.income, month.expenses]));
    $("dashboardMonthlyRows").innerHTML = months.map(month => {
      const incomeWidth = Math.max(0, Math.min(100, month.income / maximum * 100));
      const expenseWidth = Math.max(0, Math.min(100, month.expenses / maximum * 100));
      return `<article class="dashboard-month-row">
        <div class="dashboard-month-heading"><strong>${safe(month.label)}</strong><strong>${money(month.balance)}</strong></div>
        <div class="dashboard-month-metrics">
          <span>Received ${money(month.income)}</span>
          <span>Expenses ${money(month.expenses)}</span>
        </div>
        <div class="dashboard-bar-track" aria-label="Monthly received payments"><span class="dashboard-income-bar" style="width:${incomeWidth}%"></span></div>
        <div class="dashboard-bar-track" aria-label="Monthly expenses"><span class="dashboard-expense-bar" style="width:${expenseWidth}%"></span></div>
      </article>`;
    }).join("");
    message("dashboardMessage", bills.length + " bills and " + expenses.length + " expense records included. Updated just now.");
  }

  $("refreshDashboardBtn").addEventListener("click", loadBusinessDashboard);

  // BUSINESS REPORTS — read-only summaries from the signed-in owner's existing records.
  let businessReportBills = [];
  let businessReportExpenses = [];

  function reportDateRange() {
    const mode = $("reportPeriod").value;
    const today = isoToday();
    const date = new Date(today + "T12:00:00");
    let start = "", end = today;
    if (mode === "day") start = end = today;
    else if (mode === "week") {
      date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
      start = date.toISOString().slice(0, 10);
    } else if (mode === "month") start = today.slice(0, 7) + "-01";
    else if (mode === "year") start = today.slice(0, 4) + "-01-01";
    else if (mode === "custom") {
      start = $("reportFrom").value;
      end = $("reportTo").value;
    } else if (mode === "all") return { start: "", end: "", label: "All time" };
    if (!start || !end || start > end) throw new Error("Choose a valid start and end date.");
    return { start, end, label: start === end ? start : start + " to " + end };
  }

  function reportWithin(dateValue, range) {
    const value = String(dateValue || "").slice(0, 10);
    return Boolean(value) && (!range.start || value >= range.start) && (!range.end || value <= range.end);
  }

  function renderBusinessReport() {
    const range = reportDateRange();
    const billsInPeriod = businessReportBills.filter(bill => reportWithin(bill.bill_date, range));
    const paidBills = businessReportBills.filter(bill =>
      bill.payment_status === "PAID" && reportWithin(bill.paid_at || bill.bill_date, range)
    );
    const pendingBills = billsInPeriod.filter(bill => bill.payment_status !== "PAID");
    const expensesInPeriod = businessReportExpenses.filter(expense => reportWithin(expense.expense_date, range));
    const received = paidBills.reduce((sum, bill) => sum + Number(bill.total || 0), 0);
    const pending = pendingBills.reduce((sum, bill) => sum + Number(bill.total || 0), 0);
    const expenseTotal = expensesInPeriod.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    const billValue = billsInPeriod.reduce((sum, bill) => sum + Number(bill.total || 0), 0);
    $("reportRangeLabel").textContent = range.label;
    $("reportBillCount").textContent = String(billsInPeriod.length);
    $("reportReceived").textContent = money(received);
    $("reportPending").textContent = money(pending);
    $("reportExpenseTotal").textContent = money(expenseTotal);
    $("reportNet").textContent = money(received - expenseTotal);
    $("reportPaidCount").textContent = paidBills.length + (paidBills.length === 1 ? " paid bill" : " paid bills");
    $("reportPendingCount").textContent = pendingBills.length + (pendingBills.length === 1 ? " pending bill" : " pending bills");
    $("reportExpenseCount").textContent = expensesInPeriod.length + (expensesInPeriod.length === 1 ? " expense" : " expenses");
    $("reportBillValue").textContent = money(billValue) + " bill value";

    const categories = new Map();
    expensesInPeriod.forEach(expense => {
      const category = String(expense.category || "Uncategorised");
      categories.set(category, (categories.get(category) || 0) + Number(expense.amount || 0));
    });
    const sorted = Array.from(categories.entries()).sort((a,b) => b[1] - a[1]);
    $("reportExpenseCategories").innerHTML = sorted.length ? sorted.map(([category, amount]) => {
      const width = expenseTotal > 0 ? Math.max(0, Math.min(100, amount / expenseTotal * 100)) : 0;
      return `<article class="report-category-row"><div><strong>${safe(category)}</strong><span>${money(amount)}</span></div><div class="report-category-track"><span style="width:${width}%"></span></div></article>`;
    }).join("") : '<p class="muted">No recorded expenses in this period.</p>';

    $("reportSummaryNote").textContent =
      "Bills are counted by bill date; payments received use paid date when available (older records fall back to bill date); expenses use expense date.";
    return { range, billsInPeriod, paidBills, pendingBills, expensesInPeriod, received, pending, expenseTotal, billValue, sorted };
  }

  async function loadBusinessReports() {
    if (!sb || !currentUser) { message("reportsMessage", "Please sign in to view business reports.", true); return; }
    message("reportsMessage", "Preparing your business report…");
    const [billsResult, expensesResult] = await Promise.allSettled([
      fetchAllOwnedRows("bills"), fetchAllOwnedRows("expenses")
    ]);
    if (billsResult.status === "rejected" || expensesResult.status === "rejected") {
      const error = billsResult.status === "rejected" ? billsResult.reason : expensesResult.reason;
      message("reportsMessage", "Could not load report: " + (error?.message || "Please try again."), true);
      return;
    }
    businessReportBills = billsResult.value;
    businessReportExpenses = expensesResult.value;
    try { renderBusinessReport(); message("reportsMessage", "Report updated just now."); }
    catch (error) { message("reportsMessage", error?.message || "Choose a valid report period.", true); }
  }

  $("reportPeriod").addEventListener("change", () => {
    const custom = $("reportPeriod").value === "custom";
    $("reportCustomDates").classList.toggle("hidden", !custom);
    if (custom) {
      $("reportFrom").value = $("reportFrom").value || isoToday().slice(0, 7) + "-01";
      $("reportTo").value = $("reportTo").value || isoToday();
    }
    try { renderBusinessReport(); message("reportsMessage", "Report updated."); }
    catch (error) { message("reportsMessage", error.message, true); }
  });
  ["reportFrom", "reportTo"].forEach(id => $(id).addEventListener("change", () => {
    try { renderBusinessReport(); message("reportsMessage", "Report updated."); }
    catch (error) { message("reportsMessage", error.message, true); }
  }));
  $("refreshReportsBtn").addEventListener("click", loadBusinessReports);
  $("downloadReportCsvBtn").addEventListener("click", () => {
    try {
      const report = renderBusinessReport();
      const csvRows = [
        ["Metric", "Value"],
        ["Period", report.range.label],
        ["Bills created", report.billsInPeriod.length],
        ["Bill value", report.billValue],
        ["Payments received", report.received],
        ["Paid bill count", report.paidBills.length],
        ["Pending payments", report.pending],
        ["Pending bill count", report.pendingBills.length],
        ["Recorded expenses", report.expenseTotal],
        ["Expense record count", report.expensesInPeriod.length],
        ["Estimated net", report.received - report.expenseTotal],
        [],
        ["Expense category", "Amount"],
        ...report.sorted
      ];
      const csv = "\uFEFF" + csvRows.map(row => row.map(value => {
        const text = String(value ?? "");
        return '"' + text.replace(/"/g, '""') + '"';
      }).join(",")).join("\r\n");
      downloadExportFile("royal-laundry-business-report-" + isoToday() + ".csv", csv, "text/csv");
      message("reportsMessage", "Report CSV downloaded.");
    } catch (error) { message("reportsMessage", error.message || "Could not export report.", true); }
  });
  $("printBusinessReportBtn").addEventListener("click", async () => {
    const button = $("printBusinessReportBtn");
    button.disabled = true;
    button.textContent = "Preparing PDF…";
    try {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        throw new Error("The PDF generator could not load. Please check your internet connection.");
      }
      const report = renderBusinessReport();
      const JsPDF = window.jspdf.jsPDF;
      const pdf = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 15;
      const contentWidth = pageWidth - margin * 2;
      let y = margin;

      const addPageHeader = (continued = false) => {
        pdf.setFillColor(22, 92, 70);
        pdf.rect(0, 0, pageWidth, 28, "F");
        pdf.setTextColor(255, 255, 255);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(continued ? 12 : 17);
        pdf.text(continued ? "ROYAL LAUNDRY · BUSINESS REPORT" : "ROYAL LAUNDRY", margin, 12);
        if (!continued) {
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(9);
          pdf.text("BUSINESS REPORT", margin, 19);
        }
        pdf.setTextColor(35, 45, 42);
        y = 38;
        if (!continued) {
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(11);
          pdf.text("Report period", margin, y);
          pdf.setFont("helvetica", "normal");
          pdf.text(String(report.range.label || "Selected period"), margin + 31, y);
          pdf.setFontSize(8);
          pdf.setTextColor(100, 110, 106);
          pdf.text("Generated: " + new Date().toLocaleDateString("en-IN"), pageWidth - margin, y, { align: "right" });
          y += 12;
        }
      };

      const ensureSpace = (height) => {
        if (y + height > pageHeight - 20) {
          pdf.addPage();
          addPageHeader(true);
        }
      };

      const sectionTitle = (title) => {
        ensureSpace(14);
        pdf.setFillColor(232, 242, 237);
        pdf.roundedRect(margin, y - 5, contentWidth, 9, 1.5, 1.5, "F");
        pdf.setTextColor(22, 92, 70);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(10);
        pdf.text(title, margin + 3, y + 1);
        y += 12;
      };

      const inr = (value) => "INR " + Number(value || 0).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });

      addPageHeader(false);
      sectionTitle("FINANCIAL SUMMARY");

      const metrics = [
        ["Bills created", String(report.billsInPeriod.length)],
        ["Bill value", inr(report.billValue)],
        ["Payments received", inr(report.received)],
        ["Paid bills", String(report.paidBills.length)],
        ["Pending payments", inr(report.pending)],
        ["Pending bills", String(report.pendingBills.length)],
        ["Recorded expenses", inr(report.expenseTotal)],
        ["Expense records", String(report.expensesInPeriod.length)],
        ["Estimated net", inr(report.received - report.expenseTotal)]
      ];
      const gap = 5;
      const cardWidth = (contentWidth - gap) / 2;
      const cardHeight = 19;
      for (let index = 0; index < metrics.length; index += 2) {
        ensureSpace(cardHeight + 4);
        const rowY = y;
        for (let col = 0; col < 2; col += 1) {
          const metric = metrics[index + col];
          if (!metric) continue;
          const x = margin + col * (cardWidth + gap);
          pdf.setFillColor(247, 249, 248);
          pdf.setDrawColor(222, 230, 226);
          pdf.roundedRect(x, rowY, cardWidth, cardHeight, 2, 2, "FD");
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(8);
          pdf.setTextColor(93, 105, 99);
          pdf.text(metric[0], x + 4, rowY + 7);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(10);
          pdf.setTextColor(35, 48, 42);
          pdf.text(metric[1], x + 4, rowY + 14);
        }
        y += cardHeight + 3;
      }
      y += 2;

      sectionTitle("EXPENSES BY CATEGORY");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(90, 100, 95);
      pdf.text("CATEGORY", margin + 3, y);
      pdf.text("AMOUNT", pageWidth - margin - 3, y, { align: "right" });
      y += 3;
      pdf.setDrawColor(205, 216, 210);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 6;

      if (!report.sorted.length) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(90, 100, 95);
        pdf.text("No recorded expenses in this period.", margin + 3, y);
        y += 9;
      } else {
        report.sorted.forEach(([category, amount]) => {
          const lines = pdf.splitTextToSize(String(category), contentWidth - 55);
          const rowHeight = Math.max(8, lines.length * 4.5 + 3);
          ensureSpace(rowHeight);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(9);
          pdf.setTextColor(45, 55, 50);
          pdf.text(lines, margin + 3, y + 1);
          pdf.setFont("helvetica", "bold");
          pdf.text(inr(amount), pageWidth - margin - 3, y + 1, { align: "right" });
          y += rowHeight;
          pdf.setDrawColor(235, 239, 236);
          pdf.line(margin, y - 1, pageWidth - margin, y - 1);
        });
      }

      ensureSpace(22);
      y += 5;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      pdf.setTextColor(22, 92, 70);
      pdf.text("ESTIMATED NET", margin + 3, y + 3);
      pdf.text(inr(report.received - report.expenseTotal), pageWidth - margin - 3, y + 3, { align: "right" });
      y += 12;

      const note = "Calculation note: Bills are counted by bill date. Payments received use the paid date when available; older records fall back to bill date. Expenses are counted by expense date. Estimated net is payments received minus recorded expenses.";
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      pdf.setTextColor(105, 112, 108);
      pdf.text(pdf.splitTextToSize(note, contentWidth), margin, y);

      const totalPages = pdf.internal.getNumberOfPages();
      for (let page = 1; page <= totalPages; page += 1) {
        pdf.setPage(page);
        pdf.setDrawColor(220, 226, 222);
        pdf.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7);
        pdf.setTextColor(120, 128, 123);
        pdf.text("Royal Laundry & Dry Cleaners", margin, pageHeight - 8);
        pdf.text("Page " + page + " of " + totalPages, pageWidth - margin, pageHeight - 8, { align: "right" });
      }

      const filename = "royal-laundry-business-report-" + isoToday() + ".pdf";
      const blob = pdf.output("blob");
      const file = new File([blob], filename, { type: "application/pdf" });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Royal Laundry Business Report" });
          message("reportsMessage", "Text-based PDF is ready to share or save.");
        } catch (shareError) {
          if (shareError && shareError.name === "AbortError") {
            message("reportsMessage", "PDF created. Tap Print / Save as PDF again to reopen the share options.");
          } else {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
            message("reportsMessage", "Text-based PDF created. If it opens in a preview, use Share to save it to Files.");
          }
        }
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        message("reportsMessage", "Text-based PDF created. If it opens in a preview, use Share to save it to Files.");
      }
    } catch (error) {
      message("reportsMessage", error.message || "Could not create the PDF report.", true);
    } finally {
      button.disabled = false;
      button.textContent = "Print / Save as PDF";
    }
  });


  // Customer History is a separate, read-only view; it never mutates bills.
  function customerIdentity(bill) {
    const phone = String(bill.customer_phone || "").replace(/\D/g, "");
    return phone ? "phone:" + phone : "name:" + String(bill.customer_name || "").trim().toLowerCase();
  }

  function buildCustomerGroups() {
    const groups = new Map();
    customerBillsCache.forEach(bill => {
      const key = customerIdentity(bill);
      if (!key || key === "name:") return;
      if (!groups.has(key)) groups.set(key, {
        key,
        name: bill.customer_name || "Customer",
        phone: bill.customer_phone || "",
        bills: []
      });
      const group = groups.get(key);
      if (!group.phone && bill.customer_phone) group.phone = bill.customer_phone;
      if ((!group.name || group.name === "Customer") && bill.customer_name) group.name = bill.customer_name;
      group.bills.push(bill);
    });
    return Array.from(groups.values()).map(group => {
      group.bills.sort((a,b) => String(b.bill_date || b.created_at || "").localeCompare(String(a.bill_date || a.created_at || "")));
      group.totalBilled = group.bills.reduce((sum,bill) => sum + (Number(bill.total) || 0), 0);
      group.received = group.bills.filter(bill => bill.payment_status === "PAID").reduce((sum,bill) => sum + (Number(bill.total) || 0), 0);
      group.pending = group.bills.filter(bill => bill.payment_status !== "PAID").reduce((sum,bill) => sum + (Number(bill.total) || 0), 0);
      return group;
    }).sort((a,b) => a.name.localeCompare(b.name));
  }

  async function loadCustomerHistory() {
    if (!sb || !currentUser) {
      customerBillsCache = [];
      message("customerHistoryStatus", "Please sign in to view customer history.", true);
      renderCustomerHistory();
      return;
    }
    message("customerHistoryStatus", "Loading customer history…");
    try {
      customerBillsCache = await fetchAllOwnedRows("bills");
      selectedCustomerKey = null;
      renderCustomerHistory();
      const customers = buildCustomerGroups();
      message("customerHistoryStatus", customers.length + " customers found.");
    } catch (error) {
      message("customerHistoryStatus", "Could not load customer history: " + (error?.message || "Please try again."), true);
    }
  }

  function renderCustomerHistory() {
    const query = ($("customerHistorySearch").value || "").trim().toLowerCase();
    const customers = buildCustomerGroups().filter(customer =>
      [customer.name, customer.phone].some(value => String(value || "").toLowerCase().includes(query))
    );
    $("customerHistoryList").innerHTML = customers.length ? customers.map(customer => `
      <article class="bill-card">
        <div>
          <strong>${safe(customer.name)}</strong>
          <p class="muted">${safe(customer.phone || "No phone number")} · ${customer.bills.length} order(s)</p>
          <p><strong>${money(customer.totalBilled)}</strong> billed</p>
        </div>
        <div class="actions">
          <button type="button" data-customer-view="${safe(customer.key)}">View history</button>
          ${customer.phone ? `<button type="button" class="secondary" data-customer-call="${safe(customer.key)}">Call</button>` : ""}
        </div>
      </article>
    `).join("") : '<p class="muted">No customers found.</p>';

    $("customerHistoryList").querySelectorAll("[data-customer-view]").forEach(button => {
      button.addEventListener("click", () => {
        selectedCustomerKey = button.dataset.customerView;
        renderCustomerDetail();
      });
    });
    $("customerHistoryList").querySelectorAll("[data-customer-call]").forEach(button => {
      button.addEventListener("click", () => {
        const customer = buildCustomerGroups().find(item => item.key === button.dataset.customerCall);
        const phone = String(customer?.phone || "").trim().replace(/[^0-9+]/g, "");
        if (phone) window.location.href = "tel:" + phone;
      });
    });
    renderCustomerDetail();
  }

  function renderCustomerDetail() {
    const target = $("customerHistoryDetail");
    const customer = buildCustomerGroups().find(item => item.key === selectedCustomerKey);
    if (!customer) {
      target.classList.add("hidden");
      target.innerHTML = "";
      return;
    }
    target.classList.remove("hidden");
    target.innerHTML = `
      <section class="panel customer-history-detail">
        <div class="section-head">
          <div><h3>${safe(customer.name)}</h3><p class="muted">${safe(customer.phone || "No phone number")}</p></div>
          <button type="button" class="secondary" id="closeCustomerHistory">Close</button>
        </div>
        <div class="collection-summary">
          <div><span>Total billed</span><strong>${money(customer.totalBilled)}</strong></div>
          <div><span>Received</span><strong>${money(customer.received)}</strong></div>
          <div><span>Pending</span><strong>${money(customer.pending)}</strong></div>
          <div><span>Orders</span><strong>${customer.bills.length}</strong></div>
        </div>
        <h3>Previous orders</h3>
        <div class="saved-list">
          ${customer.bills.map(bill => `
            <article class="bill-card">
              <div>
                <strong>Bill #${safe(bill.bill_number || "—")}</strong>
                <p class="muted">${safe(bill.bill_date || "Date unavailable")}</p>
                <span class="payment-status ${bill.payment_status === "PAID" ? "paid" : "pending"}">${safe(bill.payment_status === "PAID" ? "PAID" : "PAYMENT PENDING")}</span>
              </div>
              <strong>${money(bill.total)}</strong>
            </article>
          `).join("")}
        </div>
      </section>
    `;
    $("closeCustomerHistory").addEventListener("click", () => {
      selectedCustomerKey = null;
      renderCustomerDetail();
    });
  }

  $("customerHistorySearch").addEventListener("input", () => {
    selectedCustomerKey = null;
    renderCustomerHistory();
  });

  // READ-ONLY BACKUP & EXPORT — never updates or deletes business records.
  async function fetchAllOwnedRows(table) {
    const rows = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await sb.from(table).select("*")
        .eq("owner_id", currentUser.id)
        .order("created_at", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    return rows;
  }

  function downloadExportFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType + ";charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function rowsToCsv(rows) {
    if (!rows.length) return "\uFEFFNo records found\r\n";
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row))));
    const cell = value => {
      if (value === null || value === undefined) return "";
      const text = typeof value === "object" ? JSON.stringify(value) : String(value);
      return '"' + text.replace(/"/g, '""') + '"';
    };
    return "\uFEFF" + [columns, ...rows.map(row => columns.map(key => row[key]))]
      .map(row => row.map(cell).join(",")).join("\r\n");
  }


  function exportDateLabel(value) {
    if (!value) return "—";
    const date = new Date(value.length === 10 ? value + "T00:00:00" : value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("en-IN");
  }

  function exportMoney(value) {
    return "INR " + Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function billItemsLabel(items) {
    if (!Array.isArray(items) || !items.length) return "—";
    return items.map(item => {
      if (typeof item === "string") return item;
      if (!item || typeof item !== "object") return String(item ?? "");
      const name = item.name || item.item || item.description || item.cloth || item.service || "Item";
      const quantity = item.quantity ?? item.qty;
      const amount = item.line_total ?? item.total ?? item.amount;
      const rates = [
        item.washing_rate ? "Wash " + exportMoney(item.washing_rate) : "",
        item.ironing_rate ? "Iron " + exportMoney(item.ironing_rate) : "",
        item.dry_cleaning_rate ? "Dry clean " + exportMoney(item.dry_cleaning_rate) : ""
      ].filter(Boolean).join(", ");
      return String(name) + (quantity !== undefined ? " × " + quantity : "") +
        (amount !== undefined ? " (" + exportMoney(amount) + ")" : "") +
        (rates ? " [" + rates + "]" : "");
    }).join("; ");
  }

  function createExportPdf(title, subtitle, orientation) {
    const pdf = new window.jspdf.jsPDF({ orientation, unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = orientation === "landscape" ? 10 : 12;
    const contentWidth = pageWidth - margin * 2;
    let y = 37;
    const header = (continued = false) => {
      pdf.setFillColor(22, 92, 70);
      pdf.rect(0, 0, pageWidth, 27, "F");
      pdf.setTextColor(255, 255, 255);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(continued ? 12 : 16);
      pdf.text(continued ? "ROYAL LAUNDRY · " + title.toUpperCase() : "ROYAL LAUNDRY", margin, 11);
      if (!continued) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.text(title.toUpperCase(), margin, 19);
      }
      pdf.setTextColor(55, 65, 60);
      y = 35;
      if (!continued) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.text(subtitle, margin, y);
        pdf.setFontSize(7.5);
        pdf.setTextColor(110, 118, 113);
        pdf.text("Generated: " + new Date().toLocaleDateString("en-IN"), pageWidth - margin, y, { align: "right" });
        y += 9;
      }
    };
    const newPage = () => { pdf.addPage(); header(true); };
    const ensure = height => { if (y + height > pageHeight - 18) newPage(); };
    const section = label => {
      ensure(13);
      pdf.setFillColor(232, 242, 237);
      pdf.roundedRect(margin, y - 4, contentWidth, 9, 1.5, 1.5, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      pdf.setTextColor(22, 92, 70);
      pdf.text(label, margin + 3, y + 1);
      y += 12;
    };
    const summary = metrics => {
      const gap = 4;
      const columns = metrics.length > 3 ? 4 : metrics.length;
      const width = (contentWidth - gap * (columns - 1)) / columns;
      for (let index = 0; index < metrics.length; index += columns) {
        ensure(20);
        for (let col = 0; col < columns; col += 1) {
          const metric = metrics[index + col];
          if (!metric) continue;
          const x = margin + col * (width + gap);
          pdf.setFillColor(247, 249, 248);
          pdf.setDrawColor(222, 230, 226);
          pdf.roundedRect(x, y, width, 17, 1.5, 1.5, "FD");
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(7);
          pdf.setTextColor(93, 105, 99);
          pdf.text(metric[0], x + 2.5, y + 6);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(9);
          pdf.setTextColor(35, 48, 42);
          pdf.text(String(metric[1]), x + 2.5, y + 12.5);
        }
        y += 20;
      }
      y += 3;
    };
    const table = (columns, rows) => {
      const drawHead = () => {
        ensure(10);
        pdf.setFillColor(22, 92, 70);
        pdf.rect(margin, y - 4, contentWidth, 9, "F");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7);
        pdf.setTextColor(255, 255, 255);
        let x = margin + 2;
        columns.forEach(column => { pdf.text(column.label, x, y + 1); x += column.width; });
        y += 9;
      };
      drawHead();
      if (!rows.length) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8.5);
        pdf.setTextColor(90, 100, 95);
        pdf.text("No records found for this export.", margin + 2, y + 3);
        y += 10;
        return;
      }
      rows.forEach((row, rowIndex) => {
        const wrapped = columns.map((column, index) =>
          pdf.splitTextToSize(String(row[index] ?? "—"), Math.max(8, column.width - 4))
        );
        const rowHeight = Math.max(7, ...wrapped.map(lines => lines.length * 3.6 + 3));
        if (y + rowHeight > pageHeight - 18) { newPage(); drawHead(); }
        if (rowIndex % 2 === 0) {
          pdf.setFillColor(247, 249, 248);
          pdf.rect(margin, y - 4, contentWidth, rowHeight, "F");
        }
        let x = margin + 2;
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7);
        pdf.setTextColor(45, 55, 50);
        wrapped.forEach((lines, index) => { pdf.text(lines, x, y); x += columns[index].width; });
        y += rowHeight;
        pdf.setDrawColor(232, 237, 233);
        pdf.line(margin, y - 1, pageWidth - margin, y - 1);
      });
    };
    const finish = () => {
      const pages = pdf.internal.getNumberOfPages();
      for (let page = 1; page <= pages; page += 1) {
        pdf.setPage(page);
        pdf.setDrawColor(220, 226, 222);
        pdf.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7);
        pdf.setTextColor(120, 128, 123);
        pdf.text("Royal Laundry & Dry Cleaners", margin, pageHeight - 7);
        pdf.text("Page " + page + " of " + pages, pageWidth - margin, pageHeight - 7, { align: "right" });
      }
      return pdf;
    };
    header(false);
    return { pdf, section, summary, table, finish };
  }

  async function saveOrShareExportPdf(pdf, filename, title) {
    const blob = pdf.output("blob");
    const file = new File([blob], filename, { type: "application/pdf" });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
        return "PDF ready to share or save.";
      } catch (error) {
        if (error && error.name === "AbortError") return "PDF created. Tap the PDF option again to reopen sharing.";
      }
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    return "PDF created. If it opens in preview, use Share to save it to Files.";
  }

  function buildBillsExportPdf(bills) {
    const records = [...bills].sort((a, b) => String(b.bill_date || b.created_at || "").localeCompare(String(a.bill_date || a.created_at || "")));
    const total = records.reduce((sum, bill) => sum + Number(bill.total || 0), 0);
    const paid = records.filter(bill => bill.payment_status === "PAID").reduce((sum, bill) => sum + Number(bill.total || 0), 0);
    const pending = records.filter(bill => bill.payment_status !== "PAID").reduce((sum, bill) => sum + Number(bill.total || 0), 0);
    const doc = createExportPdf("Bills Export", "Complete bill register · " + records.length + " records", "landscape");
    doc.section("BILL SUMMARY");
    doc.summary([["Total bills", records.length], ["Total bill value", exportMoney(total)], ["Payments received", exportMoney(paid)], ["Pending amount", exportMoney(pending)]]);
    doc.section("BILL REGISTER");
    doc.table([
      { label: "DATE", width: 23 }, { label: "BILL NO.", width: 20 },
      { label: "CUSTOMER", width: 39 }, { label: "PHONE", width: 27 },
      { label: "ITEMS / SERVICES", width: 78 }, { label: "STATUS", width: 27 },
      { label: "DELIVERY", width: 28 }, { label: "TOTAL", width: 31 }
    ], records.map(bill => [
      exportDateLabel(bill.bill_date), bill.bill_number || "—", bill.customer_name || "—",
      bill.customer_phone || "—", billItemsLabel(bill.items),
      bill.payment_status === "PAID" ? "PAID" : "PENDING",
      exportDateLabel(bill.delivery_date), exportMoney(bill.total)
    ]));
    return doc.finish();
  }

  function buildExpensesExportPdf(expenses) {
    const records = [...expenses].sort((a, b) => String(b.expense_date || b.created_at || "").localeCompare(String(a.expense_date || a.created_at || "")));
    const total = records.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    const doc = createExportPdf("Expenses Export", "Complete expense register · " + records.length + " records", "portrait");
    doc.section("EXPENSE SUMMARY");
    doc.summary([["Expense records", records.length], ["Total expenses", exportMoney(total)]]);
    doc.section("EXPENSE REGISTER");
    doc.table([
      { label: "DATE", width: 27 }, { label: "CATEGORY", width: 34 },
      { label: "DESCRIPTION", width: 57 }, { label: "PAYMENT", width: 31 },
      { label: "AMOUNT", width: 35 }
    ], records.map(expense => [
      exportDateLabel(expense.expense_date), expense.category || "—",
      expense.description || "—", expense.payment_method || "—", exportMoney(expense.amount)
    ]));
    return doc.finish();
  }

  async function runDataExport(kind) {
    if (!sb || !currentUser) {
      message("exportMessage", "Please sign in before downloading your records.", true);
      return;
    }
    const buttons = ["exportBillsCsvBtn", "exportBillsPdfBtn", "exportExpensesCsvBtn", "exportExpensesPdfBtn", "exportFullBackupBtn"]
      .map(id => $(id)).filter(Boolean);
    buttons.forEach(button => { button.disabled = true; });
    message("exportMessage", "Preparing your secure account export…");
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      if (kind === "bills" || kind === "bills-pdf") {
        const bills = await fetchAllOwnedRows("bills");
        if (kind === "bills-pdf") {
          const pdf = buildBillsExportPdf(bills);
          const result = await saveOrShareExportPdf(pdf, "royal-laundry-bills-" + stamp + ".pdf", "Royal Laundry Bills Export");
          message("exportMessage", bills.length + " bill records included. " + result);
        } else {
          downloadExportFile("royal-laundry-bills-" + stamp + ".csv", rowsToCsv(bills), "text/csv");
          message("exportMessage", bills.length + " bill records exported as CSV.");
        }
      } else if (kind === "expenses" || kind === "expenses-pdf") {
        const expenses = await fetchAllOwnedRows("expenses");
        if (kind === "expenses-pdf") {
          const pdf = buildExpensesExportPdf(expenses);
          const result = await saveOrShareExportPdf(pdf, "royal-laundry-expenses-" + stamp + ".pdf", "Royal Laundry Expenses Export");
          message("exportMessage", expenses.length + " expense records included. " + result);
        } else {
          downloadExportFile("royal-laundry-expenses-" + stamp + ".csv", rowsToCsv(expenses), "text/csv");
          message("exportMessage", expenses.length + " expense records exported as CSV.");
        }
      } else {
        const [bills, expenses] = await Promise.all([
          fetchAllOwnedRows("bills"),
          fetchAllOwnedRows("expenses")
        ]);
        const backup = {
          format: "royal-laundry-backup",
          version: 1,
          exported_at: new Date().toISOString(),
          note: "Private clothing reference photos are stored separately and are not included.",
          bills,
          expenses
        };
        downloadExportFile("royal-laundry-full-backup-" + stamp + ".json",
          JSON.stringify(backup, null, 2), "application/json");
        message("exportMessage", bills.length + " bills and " + expenses.length + " expenses included in the backup.");
      }
    } catch (error) {
      message("exportMessage", "Export failed: " + (error?.message || "Please try again."), true);
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  $("exportBillsCsvBtn").addEventListener("click", () => runDataExport("bills"));
  $("exportBillsPdfBtn").addEventListener("click", () => runDataExport("bills-pdf"));
  $("exportExpensesCsvBtn").addEventListener("click", () => runDataExport("expenses"));
  $("exportExpensesPdfBtn").addEventListener("click", () => runDataExport("expenses-pdf"));
  $("exportFullBackupBtn").addEventListener("click", () => runDataExport("full"));

  const photoViewer = $("billPhotoViewer");
  const closePhotoViewer = () => {
    if (!photoViewer) return;
    photoViewer.classList.add("hidden");
    photoViewer.setAttribute("aria-hidden", "true");
    $("billPhotoViewerImage").src = "";
    const caption = $("billPhotoViewerCaption");
    if (caption) caption.textContent = "Tap × or outside the photo to close";
    document.body.classList.remove("photo-viewer-open");
  };
  $("billPhotoViewerClose")?.addEventListener("click", closePhotoViewer);
  photoViewer?.addEventListener("click", event => {
    if (event.target === photoViewer) closePhotoViewer();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && photoViewer && !photoViewer.classList.contains("hidden")) closePhotoViewer();
  });

  $("journalDate").addEventListener("change", loadJournal);
  $("ledgerMonth").addEventListener("change", loadJournal);
  // Refresh immediately when returning to the app or its tab.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (isJournalSectionOpen()) loadJournal();
    if ($("totalPaymentsPage") && !$("totalPaymentsPage").classList.contains("hidden")) loadTotalPayments();
    if ($("clothesCollectionPage") && !$("clothesCollectionPage").classList.contains("hidden")) loadCollectionBills();
  });
  window.addEventListener("focus", () => {
    if (isJournalSectionOpen()) loadJournal();
    if ($("totalPaymentsPage") && !$("totalPaymentsPage").classList.contains("hidden")) loadTotalPayments();
    if ($("clothesCollectionPage") && !$("clothesCollectionPage").classList.contains("hidden")) loadCollectionBills();
  });
  $("expenseDate").value = isoToday();
  $("journalDate").value = isoToday();
  $("ledgerMonth").value = isoToday().slice(0, 7);

})();
