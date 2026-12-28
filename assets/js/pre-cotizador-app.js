(function() {
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => Array.from(el.querySelectorAll(q));

  // 🔐 LOGIN USERS
  const USERS = {
    "admin": "g84k$2H*9Xl!",
    "bere": "Bere1102",
    "alain": "Ala1103",
    "oscar": "Osca1104",
    "anayely": "Ana1105",
    "dayana": "Daya1106",
    "david": "dav1107",
    "alicia": "Ali1108",
    "tijuana": "Tij!50732756faA9"
  };

  // State keys
  const LS_QUOTE = "sanare_pre_quote_v1";
  const LS_THEME = "sanare_pre_theme_v1";
  const LS_TIJUANA_QUOTE = "sanare_pre_quote_tijuana_v1";
  let activeProfile = null;
  const isTijuana = () => activeProfile === 'tijuana';
  const getQuoteKey = () => isTijuana() ? LS_TIJUANA_QUOTE : LS_QUOTE;
  function getCatalog() {
    return (isTijuana() ? window.SANARE_TIJUANA_DATA : window.SANARE_PRE_COT_DATA)
      || { direcciones: [], medicamentos: [], servicios: [] };
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // Login handler
  window.checkLogin = function() {
    const rawUser = $('#user').value.trim();
    const u = rawUser.toLowerCase();
    const p = $('#pass').value.trim();
    if (Object.prototype.hasOwnProperty.call(USERS, u) && USERS[u] === p) {
      if (activeProfile !== null) return;
      if (u === 'tijuana' && (!window.SANARE_TIJUANA_DATA?.medicamentos?.length || !window.SANARE_TIJUANA_DATA?.servicios?.length)) {
        alert('No se pudo cargar el catálogo de Tijuana. Actualiza la página e intenta de nuevo.');
        return;
      }
      activeProfile = u;
      loadState();
      state.info.kam = rawUser.charAt(0).toUpperCase() + rawUser.slice(1).toLowerCase();
      if (isTijuana()) configureTijuana();
      initAuthenticatedQuote();
      saveState();
      $('#overlay').style.display = 'none';
      $('#pass').value = '';
    } else {
      alert("Usuario o contraseña incorrectos");
    }
  };

  // El catálogo y borrador de Tijuana no se mezclan con los generales.
  function configureTijuana() {
    state.info.address = 'Tijuana';
    state.info.phone = '';
    state.info.insurance = 'Pago de bolsillo';
    const insurance = $('#qInsurance');
    if (insurance) {
      const pocket = document.createElement('option');
      pocket.value = 'Pago de bolsillo';
      pocket.textContent = 'Pago de bolsillo';
      insurance.replaceChildren(pocket);
      insurance.disabled = true;
    }
    if ($('#qAddress')) $('#qAddress').disabled = true;
    if ($('#quoteTitle')) $('#quoteTitle').textContent = 'Pre Cotizador SANARÉ · Tijuana';
    if ($('#quoteSubtitle')) $('#quoteSubtitle').textContent = 'Catálogo Tijuana · tarifa de bolsillo';
    if ($('#qMedSectionTitle')) $('#qMedSectionTitle').textContent = 'Medicamentos e insumos';
    if ($('#qServSectionTitle')) $('#qServSectionTitle').textContent = 'Servicios e insumos';
    if ($('#qMedSearch')) $('#qMedSearch').placeholder = 'Buscar medicamento, insumo o código...';
    if ($('#qServSearch')) $('#qServSearch').placeholder = 'Buscar servicio, insumo o código...';
    if ($('#qAddMed')) $('#qAddMed').textContent = 'Agregar producto';
    if ($('#qMedColumnTitle')) $('#qMedColumnTitle').textContent = 'Medicamento / insumo';
    if ($('#qTijuanaNote')) $('#qTijuanaNote').hidden = false;
  }

  function isMedicalFee(item) {
    const name = String(item?.servicio || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
    return name === 'HONORARIO MEDICO';
  }

  function serviceDiscount(item) {
    if (isTijuana() && isMedicalFee(item)) return 0;
    return Math.max(0, Math.min(100, Number(item.discount) || 0));
  }

  function serviceLineTotal(item) {
    return (Number(item.precio) || 0) * (Number(item.qty) || 0) * (1 - serviceDiscount(item) / 100);
  }

  // Helper formatting functions
  function formatMoney(n) {
    return Number(n || 0).toLocaleString("es-MX", {
      style: "currency",
      currency: "MXN",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  // 💰 Pricing Mode Helper
  // Returns 'bolsillo' if Pago de bolsillo selected, else 'aseguradora'
  function getPricingMode() {
    const val = (state.info.insurance || '').trim();
    return (val === '' || val === 'Pago de bolsillo') ? 'bolsillo' : 'aseguradora';
  }

  // Surcharge multiplier for services when insurer is selected
  const SERV_INSURANCE_SURCHARGE = 1.15; // +15%

  // Get the correct price for an item based on the current payment mode.
  // Services may now carry their own bolsillo and aseguradora prices.
  function getPriceForItem(item, isService = false) {
    const mode = getPricingMode();
    if (mode === 'bolsillo') {
      const base = item.precio_bolsillo != null ? Number(item.precio_bolsillo) : Number(item.precio || 0);
      return base;
    } else {
      // Aseguradora mode
      if (!isService) {
        // Medicamentos: use precio_aseguradora from Excel if available
        if (item.precio_aseguradora != null) return Number(item.precio_aseguradora);
        return Number(item.precio || 0);
      } else {
        // Servicios: use the insurer price supplied in the updated catalog.
        if (item.precio_aseguradora != null) return Number(item.precio_aseguradora);
        // Backward-compatible fallback for services without dual prices.
        const base = Number(item.precio || 0);
        return base * SERV_INSURANCE_SURCHARGE;
      }
    }
  }

  function getTodayString(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  function getPhoneForAddress(address) {
    const val = String(address || "");
    if (val.includes("Toluca")) return "722 197 08 36";
    if (val.includes("Narvarte")) return "55 5255 8403";
    if (val.includes("Morelia")) return "4433249063";
    return "";
  }

  // State Definition
  let state = {
    info: {
      patient: "",
      doctor: "",
      insurance: "",
      kam: "CORPORATIVO",
      issueDate: getTodayString(0),
      validDate: getTodayString(30),
      scheduleDate: "",
      address: "",
      phone: "",
      dx: "",
      scheme: ""
    },
    meds: [],
    services: []
  };

  // Load state from localStorage
  function loadState() {
    try {
      const data = JSON.parse(localStorage.getItem(getQuoteKey()));
      if (data && typeof data === "object") {
        state = {
          info: { ...state.info, ...(data.info || {}) },
          meds: data.meds || [],
          services: (data.services || []).map(item => isTijuana() && isMedicalFee(item)
            ? { ...item, discount: 0 }
            : item)
        };
      }
    } catch (e) {
      console.warn("Could not load quote state:", e);
    }
  }

  // Save state to localStorage
  function saveState() {
    try {
      localStorage.setItem(getQuoteKey(), JSON.stringify(state));
    } catch (e) {
      console.warn("Could not save quote state:", e);
    }
  }

  // Bind input elements to state keys
  function bindField(selector, key) {
    const el = $(selector);
    if (!el) return;
    el.addEventListener("input", () => {
      state.info[key] = el.value;
      saveState();
      updatePreparedBy();
      updateStatus();
    });
    el.addEventListener("change", () => {
      state.info[key] = el.value;
      saveState();
      updatePreparedBy();
      updateStatus();
      // If insurance changes, reprice cart and refresh dropdowns
      if (key === 'insurance') {
        repriceCart();
        if (typeof window._refreshMedDropdown === 'function') window._refreshMedDropdown();
        if (typeof window._refreshServDropdown === 'function') window._refreshServDropdown();
      }
    });
  }

  // Reprice all cart items when insurance type changes
  function repriceCart() {
    const DATA = getCatalog();
    const mode = getPricingMode();

    // Build lookup by EAN
    const medLookup = {};
    (DATA.medicamentos || []).forEach(m => {
      if (m.catalog_id || m.ean) medLookup[m.catalog_id || m.ean] = m;
    });
    const servLookup = {};
    (DATA.servicios || []).forEach(s => {
      if (s.catalog_id || s.servicio) servLookup[s.catalog_id || s.servicio] = s;
    });

    state.meds = state.meds.map(item => {
      const src = medLookup[item.catalog_id || item.ean];
      if (!src) return item;
      if (mode === 'bolsillo' && src.precio_bolsillo != null) {
        return { ...item, precio: Number(src.precio_bolsillo) };
      } else if (mode === 'aseguradora' && src.precio_aseguradora != null) {
        return { ...item, precio: Number(src.precio_aseguradora) };
      }
      return { ...item, precio: Number(src.precio || 0) };
    });

    state.services = state.services.map(item => {
      const src = servLookup[item.catalog_id || item.servicio];
      if (!src) return item;
      // Honorario médico may be negotiated manually and must keep that amount
      // when the pricing mode changes.
      if (isMedicalFee(item) && item.precioManual) return item;
      const newPrice = mode === 'aseguradora'
        ? (src.precio_aseguradora != null ? Number(src.precio_aseguradora) : Number(src.precio || 0) * SERV_INSURANCE_SURCHARGE)
        : (src.precio_bolsillo != null ? Number(src.precio_bolsillo) : Number(src.precio || 0));
      return { ...item, precio: newPrice };
    });

    saveState();
    renderTables();
  }

  function updatePreparedBy() {
    const el = $('#quotePreparedBy');
    if (el) {
      el.textContent = `Pre cotización preparada por ${state.info.kam || "Corporativo"}`;
    }
  }

  function updateStatus() {
    const el = $('#quoteStatus');
    if (!el) return;
    const hasData = state.info.patient.trim() && (state.meds.length > 0 || state.services.length > 0);
    el.textContent = hasData ? "Pre cotización en progreso" : "Lista para capturar";
  }

  // Render elements & logic
  function renderAll() {
    // Populate simple inputs
    if ($('#qPatient')) $('#qPatient').value = state.info.patient;
    if ($('#qDoctor')) $('#qDoctor').value = state.info.doctor;
    // Insurance: restore selected option in <select>
    const insEl = $('#qInsurance');
    if (insEl) {
      const savedIns = state.info.insurance || 'Pago de bolsillo';
      // Try to set the matching option; if not found keep default
      const matchOpt = Array.from(insEl.options).find(o => o.value === savedIns);
      insEl.value = matchOpt ? savedIns : 'Pago de bolsillo';
    }
    if ($('#qKam')) $('#qKam').value = state.info.kam;
    if ($('#qIssueDate')) $('#qIssueDate').value = state.info.issueDate;
    if ($('#qValidDate')) $('#qValidDate').value = state.info.validDate;
    if ($('#qScheduleDate')) $('#qScheduleDate').value = state.info.scheduleDate;
    if ($('#qPhone')) $('#qPhone').value = state.info.phone;
    if ($('#qDx')) $('#qDx').value = state.info.dx;
    if ($('#qScheme')) $('#qScheme').value = state.info.scheme;

    updatePreparedBy();
    updateStatus();
    renderTables();
  }

  function renderTables() {
    const medTableBody = $('#qMedTable tbody');
    const servTableBody = $('#qServTable tbody');

    // 1. Medicines
    if (medTableBody) {
      medTableBody.innerHTML = state.meds.map((item, idx) => {
        const itemSubtotal = (Number(item.precio) || 0) * (Number(item.qty) || 0);
        return `
          <tr>
            <td>${escapeHtml(item.nombre)}</td>
            <td>${escapeHtml(item.ean || "—")}</td>
            <td>${item.qty}</td>
            <td>${formatMoney(item.precio)}</td>
            <td>${formatMoney(itemSubtotal)}</td>
            <td><button class="quote-remove" type="button" data-del-med="${idx}">✕</button></td>
          </tr>
        `;
      }).join("");

      // Bind delete events
      $$('[data-del-med]').forEach(btn => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.delMed);
          state.meds.splice(idx, 1);
          saveState();
          renderTables();
          updateStatus();
        });
      });
    }

    // 2. Services
    if (servTableBody) {
      servTableBody.innerHTML = state.services.map((item, idx) => {
        const itemSubtotal = serviceLineTotal(item);
        const unitPrice = isMedicalFee(item)
          ? `<input class="input quote-price-edit" id="quote-fee-${idx}" type="number" min="0" step="0.01" inputmode="decimal" data-edit-serv-price="${idx}" value="${Number(item.precio) || 0}" aria-label="Precio de honorario médico">`
          : formatMoney(item.precio);
        return `
          <tr>
            <td>${escapeHtml(item.servicio)}</td>
            <td>${item.qty}</td>
            <td>${unitPrice}</td>
            <td>${serviceDiscount(item)}%</td>
            <td data-total-serv="${idx}">${formatMoney(itemSubtotal)}</td>
            <td><button class="quote-remove" type="button" data-del-serv="${idx}">✕</button></td>
          </tr>
        `;
      }).join("");

      // Bind delete events
      $$('[data-del-serv]').forEach(btn => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.delServ);
          state.services.splice(idx, 1);
          saveState();
          renderTables();
          updateStatus();
        });
      });

      // Only Honorario Médico can be edited. The entered value is used
      // immediately in the totals and is retained when insurance changes.
      $$('[data-edit-serv-price]').forEach(input => {
        const updateMedicalFee = () => {
          const idx = Number(input.dataset.editServPrice);
          const item = state.services[idx];
          if (!item || !isMedicalFee(item)) return;
          const raw = Number(input.value);
          const amount = Number.isFinite(raw) ? Math.max(0, Math.round(raw * 100) / 100) : 0;
          state.services[idx] = { ...item, precio: amount, precioManual: true, discount: serviceDiscount(item) };
          const lineTotal = $(`[data-total-serv="${idx}"]`);
          if (lineTotal) lineTotal.textContent = formatMoney(serviceLineTotal(state.services[idx]));
          saveState();
          renderTotals();
          updateStatus();
        };
        input.addEventListener("input", updateMedicalFee);
        input.addEventListener("change", () => {
          updateMedicalFee();
          const item = state.services[Number(input.dataset.editServPrice)];
          if (item) input.value = Number(item.precio).toFixed(2);
        });
      });
    }

    renderTotals();
  }

  // Recalculate totals without rebuilding the inputs while the user types.
  function renderTotals() {
    const medTotal = state.meds.reduce((sum, item) => sum + (Number(item.precio) || 0) * (Number(item.qty) || 0), 0);
    const servTotal = state.services.reduce((sum, item) => sum + serviceLineTotal(item), 0);
    const subtotalVal = medTotal + servTotal;
    const ivaVal = servTotal * 0.16; // IVA calculated ONLY on services
    const grandTotalVal = subtotalVal + ivaVal;

    if ($('#qSubtotal')) $('#qSubtotal').textContent = formatMoney(subtotalVal);
    if ($('#qIVA')) $('#qIVA').textContent = formatMoney(ivaVal);
    if ($('#qTotal')) $('#qTotal').textContent = formatMoney(grandTotalVal);

    // Quick Stats Card updates
    if ($('#statMedCount')) $('#statMedCount').textContent = String(state.meds.length);
    if ($('#statServCount')) $('#statServCount').textContent = String(state.services.length);
    if ($('#statTotal')) $('#statTotal').textContent = formatMoney(grandTotalVal);
  }

  // Populate Dropdowns from pre-cotizador-data.js
  function initDropdowns() {
    const DATA = getCatalog();

    // Sede Dropdown
    const addressSelect = $('#qAddress');
    if (addressSelect) {
      addressSelect.innerHTML = "";
      (DATA.direcciones || []).forEach(addr => {
        const opt = document.createElement("option");
        opt.value = addr;
        opt.textContent = addr;
        addressSelect.appendChild(opt);
      });

      if (!state.info.address && DATA.direcciones.length > 0) {
        state.info.address = DATA.direcciones[0];
      }
      addressSelect.value = state.info.address;
      state.info.phone = getPhoneForAddress(state.info.address);
      if ($('#qPhone')) $('#qPhone').value = state.info.phone;

      addressSelect.addEventListener("change", () => {
        state.info.address = addressSelect.value;
        state.info.phone = getPhoneForAddress(state.info.address);
        if ($('#qPhone')) $('#qPhone').value = state.info.phone;
        saveState();
      });
    }

    // Medicine Dropdowns (loaded with search/sort)
    const medSource = (DATA.medicamentos || []).filter(m => m && m.nombre && !String(m.nombre).includes("Nombre del Artículo"));
    const servSource = (DATA.servicios || []).filter(s => s && s.servicio);

    function updateMedDropdown() {
      const select = $('#qMedSelect');
      if (!select) return;
      const term = ($('#qMedSearch')?.value || "").toLowerCase().trim();
      const sort = $('#qMedSort')?.value || "nombre";

      let list = medSource.filter(m => 
        String(m.nombre).toLowerCase().includes(term) || 
        String(m.ean || "").toLowerCase().includes(term)
      );

      if (sort === "precio") {
        list.sort((a, b) => getPriceForItem(b) - getPriceForItem(a));
      } else {
        list.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
      }

      const mode = getPricingMode();
      const modeLabel = mode === 'bolsillo' ? '💰 Bolsillo' : '🏥 Aseguradora';

      select.innerHTML = "";
      (isTijuana() ? list : list.slice(0, 300)).forEach(m => {
        const displayPrice = getPriceForItem(m);
        const opt = document.createElement("option");
        // Store all prices + mode at add time so reprice can work
        opt.value = JSON.stringify({
          ...(m.catalog_id ? { catalog_id: m.catalog_id } : {}),
          ean: m.ean,
          nombre: m.nombre,
          precio: displayPrice,
          precio_bolsillo: m.precio_bolsillo != null ? Number(m.precio_bolsillo) : null,
          precio_aseguradora: m.precio_aseguradora != null ? Number(m.precio_aseguradora) : null
        });
        opt.textContent = `${m.ean || "—"} — ${m.nombre} — ${formatMoney(displayPrice)}`;
        select.appendChild(opt);
      });
    }

    // Expose so bindField can refresh after insurance changes
    window._refreshMedDropdown = updateMedDropdown;

    $('#qMedSearch')?.addEventListener("input", updateMedDropdown);
    $('#qMedSort')?.addEventListener("change", updateMedDropdown);
    updateMedDropdown();

    // Services Dropdown
    const handleServiceDiscount = () => {
      const servSelect = $('#qServSelect');
      const discountInput = $('#qServDiscount');
      if (!discountInput) return;
      discountInput.disabled = false;
      discountInput.title = 'Descuento (%)';
      if (!servSelect || !servSelect.value) { discountInput.value = '0'; return; }
      try {
        const sObj = JSON.parse(servSelect.value);
        const isInfusion = String(sObj.servicio || "").toUpperCase().includes("INSUMOS Y SERVICIO DE INFUSIÓN");
        const fixedFee = isTijuana() && isMedicalFee(sObj);
        discountInput.value = fixedFee ? '0' : (isInfusion ? '50' : '0');
        discountInput.disabled = fixedFee;
        if (fixedFee) discountInput.title = 'El honorario médico se captura como importe final, sin descuento.';
      } catch (e) {}
    };

    function updateServDropdown() {
      const select = $('#qServSelect');
      if (!select) return;
      const term = ($('#qServSearch')?.value || "").toLowerCase().trim();
      const sort = $('#qServSort')?.value || "nombre";

      let list = servSource.filter(s => 
        String(s.servicio).toLowerCase().includes(term) || String(s.codigo || '').toLowerCase().includes(term)
      );

      if (sort === "precio") {
        list.sort((a, b) => getPriceForItem(b, true) - getPriceForItem(a, true));
      } else {
        list.sort((a, b) => String(a.servicio).localeCompare(String(b.servicio), "es"));
      }

      const mode = getPricingMode();

      select.innerHTML = "";
      list.forEach(s => {
        const opt = document.createElement("option");
        const displayPrice = getPriceForItem(s, true);
        opt.value = JSON.stringify({
          ...(s.catalog_id ? { catalog_id: s.catalog_id, codigo: s.codigo } : {}),
          servicio: s.servicio,
          precio: displayPrice,
          precio_bolsillo: s.precio_bolsillo != null ? Number(s.precio_bolsillo) : null,
          precio_aseguradora: s.precio_aseguradora != null ? Number(s.precio_aseguradora) : null
        });
        opt.textContent = `${s.codigo ? s.codigo + ' - ' : ''}${s.servicio} - ${formatMoney(displayPrice)}`;
        select.appendChild(opt);
      });

      handleServiceDiscount();
    }

    // Expose so bindField can refresh after insurance changes
    window._refreshServDropdown = updateServDropdown;

    $('#qServSearch')?.addEventListener("input", updateServDropdown);
    $('#qServSort')?.addEventListener("change", updateServDropdown);
    $('#qServSelect')?.addEventListener("change", handleServiceDiscount);
    updateServDropdown();


    // Add row button events
    $('#qAddMed')?.addEventListener("click", () => {
      const select = $('#qMedSelect');
      if (!select || !select.value) return;
      try {
        const item = JSON.parse(select.value);
        const qtyVal = Math.max(1, Number($('#qMedQty')?.value || 1));
        state.meds.push({ ...item, qty: qtyVal });
        saveState();
        renderTables();
        updateStatus();
        // Reset qty
        if ($('#qMedQty')) $('#qMedQty').value = "1";
      } catch (e) {
        console.error("Could not add medicine:", e);
      }
    });

    $('#qAddServ')?.addEventListener("click", () => {
      const select = $('#qServSelect');
      if (!select || !select.value) return;
      try {
        const item = JSON.parse(select.value);
        const qtyVal = Math.max(1, Number($('#qServQty')?.value || 1));
        const discVal = isTijuana() && isMedicalFee(item)
          ? 0
          : Math.max(0, Math.min(100, Number($('#qServDiscount')?.value || 0)));
        state.services.push({ ...item, qty: qtyVal, discount: discVal });
        saveState();
        renderTables();
        updateStatus();
        // Reset inputs
        if ($('#qServQty')) $('#qServQty').value = "1";
        if ($('#qServDiscount')) $('#qServDiscount').value = "0";
      } catch (e) {
        console.error("Could not add service:", e);
      }
    });
  }

  // Reset function
  function initReset() {
    $('#btnQuoteReset')?.addEventListener("click", () => {
      state.info = {
        patient: "",
        doctor: "",
        insurance: isTijuana() ? "Pago de bolsillo" : "",
        kam: state.info.kam || "CORPORATIVO",
        issueDate: getTodayString(0),
        validDate: getTodayString(30),
        scheduleDate: "",
        address: getCatalog().direcciones?.[0] || "",
        phone: getPhoneForAddress(getCatalog().direcciones?.[0] || ""),
        dx: "",
        scheme: ""
      };
      state.meds = [];
      state.services = [];
      saveState();
      renderAll();
      if ($('#qAddress')) $('#qAddress').value = state.info.address;
      if (typeof window._refreshMedDropdown === 'function') window._refreshMedDropdown();
      if (typeof window._refreshServDropdown === 'function') window._refreshServDropdown();
    });
  }

  // Firebase Log Helper
  function logToFirebase(exportType) {
    if (typeof window.saveQuoteToFirebase === "function") {
      window.saveQuoteToFirebase({
        tipo_exportacion: exportType,
        paciente: state.info.patient || "No especificado",
        medico: state.info.doctor || "No especificado",
        kam: state.info.kam || "No especificado",
        sede: state.info.address || "No especificado",
        total: $('#qTotal') ? $('#qTotal').textContent : "$ 0.00",
        medicamentos_count: state.meds.length,
        servicios_count: state.services.length,
        detalles_completos: JSON.stringify({ info: state.info, meds: state.meds, services: state.services })
      });
    }
  }

  // PDF Export Logic using html2pdf.js
  function initPdfExport() {
    const btn = $('#btnQuotePrint');
    if (!btn) return;

    function getPdfFileName() {
      let sede = (state.info.address || "Sede").trim().split(" ")[0];
      let patient = (state.info.patient || "Paciente").trim();
      let date = (state.info.issueDate || getTodayString(0));
      
      sede = sede.replace(/[^a-z0-9]/gi, "_");
      patient = patient.replace(/[^a-z0-9]/gi, "_");
      date = date.replace(/[^0-9\-]/g, "_");
      return `${sede}_${patient}_${date}.pdf`;
    }

    btn.addEventListener("click", function() {
      const element = document.getElementById("cotizador");
      if (!element || typeof html2pdf === "undefined") {
        alert("La librería PDF no se cargó correctamente. Revisa tu conexión.");
        return;
      }

      const ww = (element.scrollWidth || 980) + 120;
      const wh = (element.scrollHeight || 1600) + 120;

      const opt = {
        margin: [10, 10, 10, 10],
        filename: getPdfFileName(),
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: false,
          backgroundColor: "#ffffff",
          scrollX: 0,
          scrollY: 0,
          windowWidth: ww,
          windowHeight: wh,
          onclone: (clonedDoc) => {
            // Add print/pdf export markers
            clonedDoc.body.classList.add("pdf-export");
            clonedDoc.body.style.padding = "12px";

            // Inject custom overrides for print layout (keep table structure, fit on single page if possible)
            const style = clonedDoc.createElement("style");
            style.textContent = `
              .pdf-export #cotizador { padding: 14px !important; margin: 0 !important; }
              .pdf-export .topbar-pre { display: none !important; }
              .pdf-export .quote-head-actions { display: none !important; }
              .pdf-export .quote-hint { display: none !important; }
              .pdf-export .mini-list { display: none !important; }
              .pdf-export .quote-remove { display: none !important; }
              .pdf-export .toolbar-grid { display: none !important; }
              .pdf-export table button { display: none !important; }
              .pdf-export .quote-stats { display: none !important; }
              .pdf-export #overlay { display: none !important; }
              .pdf-export .pre-cotizador-container { padding: 0 !important; }
              .pdf-export .quote-shell { box-shadow: none !important; border: none !important; padding: 0 !important; }
              .pdf-export .quote-grid { grid-template-columns: 1fr !important; }
              .pdf-export .card-flat { box-shadow: none !important; border: 1px solid #d8cdc7 !important; background: #fff !important; margin-bottom: 12px !important; }

              /* Convert interactive fields into flat structured blocks for clean PDF rendering */
              .pdf-export .pdf-static {
                padding: 10px 12px !important;
                border: 1px solid #d8cdc7 !important;
                border-radius: 12px !important;
                background: #fffaf8 !important;
                font-size: 13px !important;
                min-height: 40px !important;
                display: flex;
                align-items: center;
                color: #1e1b1a !important;
                box-sizing: border-box;
              }
              .pdf-export .pdf-static.multiline {
                align-items: flex-start;
                white-space: pre-wrap;
                min-height: 60px !important;
              }
            `;
            clonedDoc.head.appendChild(style);

            // Replace inputs, selects, textareas with flat text divs
            clonedDoc.querySelectorAll('input:not([type="hidden"]), textarea, select').forEach(el => {
              if (el.style.display === 'none') return;
              const originalEl = document.getElementById(el.id);
              if (!originalEl) return;

              const div = clonedDoc.createElement('div');
              div.className = originalEl.tagName === 'TEXTAREA' ? 'pdf-static multiline' : 'pdf-static';
              div.textContent = originalEl.tagName === 'SELECT' ? (originalEl.options[originalEl.selectedIndex]?.text || '') : (originalEl.value || '');
              div.style.width = '100%';

              el.parentNode.replaceChild(div, el);
            });
          }
        },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
      };

      html2pdf().set(opt).from(element).save();
      setTimeout(() => logToFirebase("PDF"), 1000);
    });
  }

  // Image Export Logic using html2canvas & premium preview modal
  function initImageExport() {
    const btn = $('#btnQuoteImg');
    if (!btn) return;

    function getFileName() {
      let sede = (state.info.address || "Sede").trim().split(" ")[0];
      let patient = (state.info.patient || "Paciente").trim();
      let date = (state.info.issueDate || getTodayString(0));
      
      sede = sede.replace(/[^a-z0-9]/gi, "_");
      patient = patient.replace(/[^a-z0-9]/gi, "_");
      date = date.replace(/[^0-9\-]/g, "_");
      return `${sede}_${patient}_${date}.png`;
    }

    function showImageModal(dataURL, nombreArchivo) {
      const modal = document.createElement("div");
      modal.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(11,30,51,0.95);z-index:999999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;overflow-y:auto;";

      const card = document.createElement("div");
      card.style.cssText = "background:var(--bg2);padding:24px;border-radius:24px;max-width:500px;width:100%;box-shadow:0 20px 40px rgba(0,0,0,0.3);text-align:center;color:var(--text);border:1px solid var(--stroke);";

      const title = document.createElement("h3");
      title.textContent = "Pre Cotización Generada";
      title.style.cssText = "margin:0 0 10px 0;font-size:18px;font-weight:800;";
      card.appendChild(title);

      const img = document.createElement("img");
      img.src = dataURL;
      img.style.cssText = "max-width:100%;max-height:40vh;border-radius:12px;border:1px solid var(--stroke);margin-bottom:14px;object-fit:contain;box-shadow:var(--shadow2);";
      card.appendChild(img);

      const msg = document.createElement("p");
      msg.textContent = "La imagen se ha preparado correctamente. Puedes descargarla o compartirla directamente desde aquí.";
      msg.style.cssText = "font-size:13px;color:var(--muted);margin:0 0 18px 0;line-height:1.4;";
      card.appendChild(msg);

      const btnContainer = document.createElement("div");
      btnContainer.style.cssText = "display:flex;gap:10px;justify-content:center;flex-wrap:wrap;";

      const downloadBtn = document.createElement("button");
      downloadBtn.textContent = "⬇️ Descargar";
      downloadBtn.style.cssText = "padding:12px 20px;border:none;border-radius:12px;background:#0b1e33;color:#fff;font-weight:700;cursor:pointer;font-size:14px;";
      downloadBtn.onclick = function() {
        const a = document.createElement("a");
        a.href = dataURL;
        a.download = nombreArchivo;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      };
      btnContainer.appendChild(downloadBtn);

      const shareBtn = document.createElement("button");
      shareBtn.textContent = "📤 Compartir";
      shareBtn.style.cssText = "padding:12px 20px;border:none;border-radius:12px;background:#25D366;color:#fff;font-weight:700;cursor:pointer;font-size:14px;";
      shareBtn.onclick = function() {
        try {
          fetch(dataURL)
            .then(res => res.blob())
            .then(blob => {
              const file = new File([blob], nombreArchivo, { type: 'image/png' });
              if (navigator.canShare && navigator.canShare({ files: [file] })) {
                navigator.share({
                  files: [file],
                  title: 'Pre Cotización SANARÉ',
                  text: 'Adjunto Pre Cotización SANARÉ'
                }).catch(err => {
                  if (err.name !== 'AbortError') alert("No se pudo compartir de forma nativa.");
                });
              } else {
                alert("Tu dispositivo o navegador no soporta compartir este tipo de archivo directamente.");
              }
            });
        } catch (e) {
          alert("Error al intentar compartir la imagen.");
        }
      };
      btnContainer.appendChild(shareBtn);

      const closeBtn = document.createElement("button");
      closeBtn.textContent = "✕ Cerrar";
      closeBtn.style.cssText = "padding:12px 20px;border:none;border-radius:12px;background:#555;color:#fff;font-weight:700;cursor:pointer;font-size:14px;";
      closeBtn.onclick = function() {
        document.body.removeChild(modal);
      };
      btnContainer.appendChild(closeBtn);

      card.appendChild(btnContainer);
      modal.appendChild(card);
      document.body.appendChild(modal);
    }

    btn.addEventListener("click", function() {
      const originalText = btn.innerText;
      btn.innerText = "⏳ Generando...";
      btn.disabled = true;

      // Select target element
      const target = document.querySelector(".quote-shell");

      html2canvas(target, {
        scale: 3,
        useCORS: false,
        windowWidth: 1100,
        onclone: (clonedDoc) => {
          // Hide capturing UI
          clonedDoc.querySelectorAll('.quote-head-actions, .toolbar-grid, .quote-remove, .topbar-pre').forEach(el => el.style.display = 'none');
          
          const qShell = clonedDoc.querySelector(".quote-shell");
          if (qShell) {
            qShell.style.width = "1100px";
            qShell.style.maxWidth = "none";
            qShell.style.boxShadow = "none";
            qShell.style.border = "none";
            qShell.style.margin = "0";
            qShell.style.padding = "24px";
            qShell.style.background = "#ffffff";
          }

          // Flat static text styling
          clonedDoc.querySelectorAll('input:not([type="hidden"]), textarea, select').forEach(el => {
            if (el.style.display === 'none') return;
            const originalEl = document.getElementById(el.id);
            if (!originalEl) return;

            const div = clonedDoc.createElement('div');
            div.textContent = originalEl.tagName === 'SELECT' ? (originalEl.options[originalEl.selectedIndex]?.text || '') : (originalEl.value || '');
            
            const compStyle = window.getComputedStyle(originalEl);
            div.style.width = originalEl.offsetWidth ? originalEl.offsetWidth + 'px' : '100%';
            div.style.minHeight = originalEl.offsetHeight ? originalEl.offsetHeight + 'px' : '40px';
            div.style.padding = compStyle.padding || '10px';
            div.style.border = compStyle.border || '1px solid #d8cdc7';
            div.style.borderRadius = compStyle.borderRadius || '10px';
            div.style.background = '#fffaf8';
            div.style.fontFamily = 'Poppins, sans-serif';
            div.style.fontSize = compStyle.fontSize || '14px';
            div.style.color = '#1e1b1a';
            div.style.boxSizing = 'border-box';
            div.style.display = 'flex';
            div.style.alignItems = originalEl.tagName === 'TEXTAREA' ? 'flex-start' : 'center';
            div.style.overflowWrap = 'break-word';
            div.style.whiteSpace = originalEl.tagName === 'TEXTAREA' ? 'pre-wrap' : 'nowrap';
            div.style.overflow = 'hidden';

            el.parentNode.replaceChild(div, el);
          });
        }
      }).then(canvas => {
        const dataURL = canvas.toDataURL("image/png");
        btn.innerText = originalText;
        btn.disabled = false;
        showImageModal(dataURL, getFileName());
        logToFirebase("IMAGEN");
      }).catch(err => {
        console.error("Image generation failed:", err);
        btn.innerText = originalText;
        btn.disabled = false;
        alert("Ocurrió un error al generar la imagen.");
      });
    });
  }

  // Theme Controller
  function initTheme() {
    const btn = $('#toggleThemeBtn');
    if (!btn) return;

    function applyTheme(theme) {
      document.body.dataset.theme = theme;
      const themeLabel = btn.querySelector('.theme-label');
      const themeIcon = btn.querySelector('i');
      if (themeLabel) themeLabel.textContent = theme === "dark" ? "Oscuro" : "Claro";
      if (themeIcon) themeIcon.className = theme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon";
    }

    // Default load
    let currentTheme = "light";
    try {
      currentTheme = localStorage.getItem(LS_THEME) || "light";
    } catch(e) {}
    applyTheme(currentTheme);

    btn.addEventListener("click", () => {
      currentTheme = currentTheme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(LS_THEME, currentTheme);
      } catch(e) {}
      applyTheme(currentTheme);
    });
  }

  // El perfil se valida antes de cargar datos, precios y borradores.
  function initAuthenticatedQuote() {
    initDropdowns();
    renderAll();
    initReset();
    initPdfExport();
    initImageExport();

    // Bind other inputs
    bindField('#qPatient', 'patient');
    bindField('#qDoctor', 'doctor');
    bindField('#qInsurance', 'insurance');  // select — triggers repriceCart on change
    bindField('#qKam', 'kam');
    bindField('#qIssueDate', 'issueDate');
    bindField('#qValidDate', 'validDate');
    bindField('#qScheduleDate', 'scheduleDate');
    bindField('#qDx', 'dx');
    bindField('#qScheme', 'scheme');
  }

  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    $('.login-card')?.addEventListener('keydown', event => { if (event.key === 'Enter') window.checkLogin(); });
    $('#logoutBtn')?.addEventListener('click', () => { if (activeProfile !== null) location.reload(); });
  });

})();
