document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('search-input');
    const mainContent = document.getElementById('main-content');
    const siteModal = document.getElementById('site-modal');
    const closeModal = document.querySelector('.close-modal');
    const modalSiteName = document.getElementById('modal-site-name');
    const modalDevicesList = document.getElementById('modal-devices-list');

    let currentView = 'home'; // 'home' o 'guardia'

    // --- PERSISTENCIA (localStorage) ---
    let userShortcuts = JSON.parse(localStorage.getItem('user_shortcuts') || '[]');
    let userAlarmCells = JSON.parse(localStorage.getItem('user_alarm_cells') || '{}');
    let userBrowsers = JSON.parse(localStorage.getItem('user_browsers') || '{}');

    // --- LÓGICA DE BÚSQUEDA ---
    function formatSearchQuery(query) {
        query = query.trim().toUpperCase();
        // Si el usuario pone un número corto (ej: 21 o 021), lo convertimos a ME00021
        if (/^\d+$/.test(query)) {
            return "ME" + query.padStart(5, '0');
        }
        return query;
    }

    function handleSearch() {
        const rawQuery = searchInput.value.trim();
        
        if (currentView === 'guardia') {
            renderGuardia(rawQuery);
            return;
        }

        if (!rawQuery) {
            showHome();
            return;
        }

        const query = formatSearchQuery(rawQuery);
        const queryLower = query.toLowerCase();

        // 1. Buscar en Accesos (Nativos + Usuario)
        const allShortcuts = [...ACCESOS_DATA, ...userShortcuts];
        const accesoMatch = allShortcuts.find(acc => 
            acc.nombre.toLowerCase() === rawQuery.toLowerCase()
        );
        if (accesoMatch) {
            window.open(accesoMatch.url, '_blank');
            searchInput.value = '';
            return;
        }

        // 2. Filtrar Sitios
        const filteredSites = SITIOS_DATA.filter(site => {
            // REGLA DE BÚSQUEDA EXACTA: 
            // Si el query es un ID de sitio completo (ej: ME00021), solo mostrar ese.
            if (query.length >= 7 && (query.startsWith("ME") || query.startsWith("MER"))) {
                return site.nombre === query;
            }
            
            // Si el usuario puso un ID parcial (ej: "21"), filtrar solo por el nombre del sitio
            // Esto evita que sitios como ME00112 aparezcan porque contienen "21" en sus radioenlaces
            if (site.nombre.includes(query)) return true;
            
            // Si no es una búsqueda numérica, permitir buscar en dispositivos
            if (!/^\d+$/.test(rawQuery)) {
                return site.dispositivos.some(dev => 
                    dev.nombre.toLowerCase().includes(queryLower) || 
                    dev.ip.includes(query)
                );
            }
            return false;
        });

        renderSearchResults(filteredSites);
    }

    function renderSearchResults(sites) {
        if (sites.length === 0) {
            mainContent.innerHTML = `<div class="empty-state"><i class="fas fa-search-minus"></i><p>Sin resultados</p></div>`;
            return;
        }

        let html = '<div class="sites-grid">';
        sites.forEach(site => {
            html += `
                <div class="site-card" onclick="showSiteDetails('${site.nombre}')">
                    <div class="site-name">${site.nombre}</div>
                    <div class="site-info">${site.dispositivos.length} dispositivos</div>
                </div>
            `;
        });
        html += '</div>';
        mainContent.innerHTML = html;
    }

    window.showSiteDetails = (siteName) => {
        // Asegurar que buscamos el sitio con el nombre exacto (7 chars)
        const site = SITIOS_DATA.find(s => s.nombre === siteName.substring(0, 7));
        if (!site) return;

        modalSiteName.textContent = site.nombre;
        modalDevicesList.innerHTML = '';
        
        const devices = site.dispositivos;
        
        // Orden exacto: CELDAS -> EQUIPOS -> ENLACES
        const celdas = devices.filter(d => d.tipo === 'CELDA');
        const enlaces = devices.filter(d => d.tipo === 'ENLACE');
        const equipos = devices.filter(d => d.tipo !== 'CELDA' && d.tipo !== 'ENLACE');

        let html = '';

        if (celdas.length > 0) {
            html += `<div class="device-category-title">CELDAS (${celdas.length})</div>`;
            celdas.forEach(dev => html += renderDeviceItem(dev));
        }

        if (equipos.length > 0) {
            html += `<div class="device-category-title">EQUIPOS (${equipos.length})</div>`;
            equipos.forEach(dev => html += renderDeviceItem(dev));
        }

        if (enlaces.length > 0) {
            html += `<div class="device-category-title">RADIOENLACES (${enlaces.length})</div>`;
            enlaces.forEach(dev => html += renderDeviceItem(dev));
        }

        modalDevicesList.innerHTML = html;
        siteModal.style.display = 'block';
    };

    function renderDeviceItem(dev) {
        const isAlarm = dev.alarma || userAlarmCells[dev.nombre];
        const bellColor = isAlarm ? '#FFD700' : 'rgba(0, 230, 255, 0.3)';
        const celdaClass = dev.tipo === 'CELDA' ? 'celda-item' : '';
        const alarmClass = isAlarm ? 'has-alarm' : '';
        
        const currentBrowser = userBrowsers[dev.nombre] || 'Default';

        return `
            <div class="device-item ${celdaClass} ${alarmClass}">
                <div class="device-main">
                    <div class="device-title">${dev.nombre}</div>
                    <div class="device-sub">${dev.tipo} | ${dev.ip}</div>
                    <div style="margin-top: 5px;">
                        <select class="browser-select" onchange="setDeviceBrowser('${dev.nombre}', this.value)">
                            <option value="Default" ${currentBrowser === 'Default' ? 'selected' : ''}>🌐 Navegador</option>
                            <option value="Chrome" ${currentBrowser === 'Chrome' ? 'selected' : ''}>Chrome</option>
                            <option value="Edge" ${currentBrowser === 'Edge' ? 'selected' : ''}>Edge (IE Mode)</option>
                            <option value="LibreWolf" ${currentBrowser === 'LibreWolf' ? 'selected' : ''}>LibreWolf / Firefox</option>
                        </select>
                    </div>
                </div>
                <div class="device-actions">
                    <button class="circle-btn" style="color: ${bellColor}; border-color: ${bellColor}" 
                            onclick="toggleAlarmCell('${dev.nombre}', this)">
                        <i class="fas fa-bell"></i>
                    </button>
                    <button class="circle-btn test-btn" onclick="testIP(this, '${dev.ip}')">
                        <i class="fas fa-plug"></i>
                    </button>
                    <a href="${dev.url}" target="_blank" class="circle-btn" onclick="openWithBrowser(event, '${dev.url}', '${dev.nombre}')">
                        <i class="fas fa-external-link-alt"></i>
                    </a>
                </div>
            </div>
        `;
    }

    window.setDeviceBrowser = (cellName, browser) => {
        userBrowsers[cellName] = browser;
        localStorage.setItem('user_browsers', JSON.stringify(userBrowsers));
    };

    window.openWithBrowser = (event, url, cellName) => {
        const browser = userBrowsers[cellName];
        if (!browser || browser === 'Default') return;

        event.preventDefault(); // Evitar la apertura normal

        // Intentar abrir mediante protocolos específicos
        let protocolUrl = url;
        if (browser === 'Chrome') {
            protocolUrl = "googlechrome://" + url.replace("http://", "").replace("https://", "");
        } else if (browser === 'Edge') {
            protocolUrl = "microsoft-edge:" + url;
        } else if (browser === 'LibreWolf') {
            // Firefox/LibreWolf usan a veces esquemas similares
            protocolUrl = "firefox://open-url?url=" + encodeURIComponent(url);
        }

        // 1. Copiar al portapapeles siempre (como respaldo rápido)
        const tempInput = document.createElement("input");
        tempInput.value = url;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand("copy");
        document.body.removeChild(tempInput);

        // 2. Intentar lanzar el protocolo
        window.location.href = protocolUrl;

        // 3. Avisar al usuario (el portapapeles ya tiene la URL)
        setTimeout(() => {
            alert(`Si no se abrió automáticamente en ${browser}, la URL ya está copiada.\nSolo pégala (Ctrl+V) en el navegador deseado.`);
        }, 800);
    };

    window.toggleAlarmCell = (cellName, btn) => {
        userAlarmCells[cellName] = !userAlarmCells[cellName];
        localStorage.setItem('user_alarm_cells', JSON.stringify(userAlarmCells));
        const isAlarm = userAlarmCells[cellName];
        const color = isAlarm ? '#FFD700' : 'rgba(0, 230, 255, 0.3)';
        btn.style.color = color;
        btn.style.borderColor = color;
        // Refrescar el borde del item si es celda
        const item = btn.closest('.device-item');
        if (item.classList.contains('celda-item')) {
            item.classList.toggle('has-alarm', isAlarm);
        }
    };

    // --- LÓGICA DE ACCESOS ---
    window.toggleShortcutForm = () => {
        const container = document.getElementById('add-shortcut-container');
        container.style.display = container.style.display === 'none' ? 'block' : 'none';
    };

    window.saveNewShortcut = () => {
        const name = document.getElementById('new-shortcut-name').value.trim().toUpperCase();
        let url = document.getElementById('new-shortcut-url').value.trim();
        if (!name || !url) return alert("Completa nombre y URL");
        if (!url.startsWith('http')) url = 'https://' + url;
        userShortcuts.push({ nombre: name, url: url });
        localStorage.setItem('user_shortcuts', JSON.stringify(userShortcuts));
        document.getElementById('new-shortcut-name').value = '';
        document.getElementById('new-shortcut-url').value = '';
        toggleShortcutForm();
        showHome();
    };

    window.showHome = () => {
        currentView = 'home';
        document.querySelectorAll('.action-btn').forEach(b => b.classList.remove('active'));
        document.getElementById('btn-home').classList.add('active');
        
        const allShortcuts = [...ACCESOS_DATA, ...userShortcuts];
        let html = `<div class="guardia-section"><div class="guardia-title">ACCESOS DIRECTOS</div><div class="accesos-grid">`;
        allShortcuts.forEach(acc => {
            html += `<a href="${acc.url}" target="_blank" class="acceso-card">${acc.nombre}</a>`;
        });
        html += `</div></div><div class="empty-state"><i class="fas fa-satellite"></i><p>Monitor Mendoza</p></div>`;
        mainContent.innerHTML = html;
    };

    window.toggleGuardia = () => {
        currentView = 'guardia';
        document.querySelectorAll('.action-btn').forEach(b => b.classList.remove('active'));
        document.getElementById('btn-guardia').classList.add('active');
        renderGuardia();
    };

    function renderGuardia(filter = '') {
        const query = formatSearchQuery(filter);
        let html = '<div class="guardia-container">';
        
        for (let g in GUARDIA_DATA) {
            const groupSites = GUARDIA_DATA[g];
            const groupHasMatch = filter && groupSites.some(s => s.toUpperCase().includes(query.replace('ME', '')));
            const groupTitleClass = groupHasMatch ? 'highlight' : '';
            
            html += `
                <div class="guardia-section">
                    <div class="guardia-title ${groupTitleClass}">
                        GRUPO ${g} <span class="guardia-count">(${groupSites.length})</span>
                    </div>
                    <div class="guardia-list">
            `;
            
            groupSites.forEach(siteName => {
                // El sitio tiene match si el filtro (ej: 21) está en el nombre (ME00021)
                const isMatch = filter && siteName.includes(query.replace('ME', ''));
                const highlightClass = isMatch ? 'highlight' : '';
                
                html += `
                    <div class="site-row ${highlightClass}" onclick="showSiteDetails('${siteName}')">
                        ${siteName}
                    </div>
                `;
            });
            html += '</div></div>';
        }
        html += '</div>';
        mainContent.innerHTML = html;
    }

    // --- LÓGICA DE VPN ---
    window.checkVPNStatus = async () => {
        const btn = document.getElementById('btn-vpn');
        if (!btn) return;
        const testIP = VPN_CHECK_IPS[0];
        try {
            const controller = new AbortController();
            setTimeout(() => controller.abort(), 2000);
            await fetch(`http://${testIP}`, { mode: 'no-cors', signal: controller.signal });
            btn.classList.add('vpn-up'); btn.classList.remove('vpn-down');
        } catch (e) {
            btn.classList.add('vpn-down'); btn.classList.remove('vpn-up');
        }
    };

    window.handleVPN = () => {
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (isMobile) {
            const isAndroid = /Android/i.test(navigator.userAgent);
            window.location.href = isAndroid ? "intent://#Intent;scheme=forticlient;package=com.fortinet.forticlient_vpn;end" : "forticlient://";
        } else {
            alert("En PC: Asegúrate de tener FortiClient conectado.");
        }
    };

    window.testIP = async (btn, ip) => {
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        try {
            const controller = new AbortController();
            setTimeout(() => controller.abort(), 3000);
            await fetch(`http://${ip}`, { mode: 'no-cors', signal: controller.signal });
            btn.classList.add('up'); btn.classList.remove('down');
            btn.innerHTML = '<i class="fas fa-check"></i>';
        } catch (e) {
            btn.classList.add('down'); btn.classList.remove('up');
            btn.innerHTML = '<i class="fas fa-times"></i>';
        }
    };

    searchInput.addEventListener('input', handleSearch);
    closeModal.onclick = () => siteModal.style.display = 'none';
    window.onclick = (e) => { if (e.target == siteModal) siteModal.style.display = 'none'; };

    showHome();
    checkVPNStatus();
    setInterval(checkVPNStatus, 15000);
});
