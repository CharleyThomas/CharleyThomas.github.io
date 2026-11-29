/**
 * easy-html/bridge.js
 * Strict modular parser for /font/registry.txt, /easy-html/general-layout.txt, and page .txt files.
 */

const CONFIG = {
    fontRegistryPath: '/font/registry.txt',
    fontFolder: '/font/',
    generalLayoutPath: '/easy-html/general-layout.txt',
    easyHtmlFolder: '/easy-html/',
    githubRepo: 'CharleyThomas/CharleyThomas.github.io'
};

// Strict validation dictionaries
const VALIDATORS = {
    weightMap: {
        'extra-light': 200,
        'light': 300,
        'regular': 400,
        'medium': 500,
        'bold': 700,
        'extra-bold': 800
    },
    italicWeightMap: {
        'italic-extra-light': 200,
        'italic-light': 300,
        'italic-regular': 400,
        'italic-medium': 500,
        'italic-bold': 700,
        'italic-extra-bold': 800
    },
    navStyle: ['regular', 'semi-detached', 'floating'],
    logoLocation: ['left', 'centre', 'right'],
    quickLinkLocation: ['left', 'right'],
    hamburgerLocation: ['left', 'right'],
    yesNo: ['yes', 'no'],
    menuStyle: ['drop-down', 'side-bar', 'fill-screen'],
    menuTransition: ['fall', 'rise', 'left', 'right']
};

/**
 * Strips parenthetical documentation comments like "(if no quick link, leave blank)"
 */
function stripComment(rawValue) {
    if (!rawValue) return '';
    return rawValue.replace(/\([^)]*\)/g, '').trim();
}

/**
 * Strips single or double quotes around a string
 */
function stripQuotes(str) {
    return str.replace(/^['"]|['"]$/g, '').trim();
}

/**
 * Strictly parses "FFFFFF 100%" into CSS rgba()
 */
function parseHexAlpha(raw, keyName) {
    const cleaned = stripComment(raw);
    const match = cleaned.match(/^([0-9A-Fa-f]{6})\s+(\d{1,3})%$/);
    if (!match) {
        console.error(`[bridge.js] Strict Validation Error on '${keyName}': Expected "XXXXXX YY%" (valid 6-char hex + percentage), got "${cleaned}"`);
        return null;
    }
    const hex = match[1];
    const alphaPercent = parseInt(match[2], 10);
    if (alphaPercent < 0 || alphaPercent > 100) {
        console.error(`[bridge.js] Strict Validation Error on '${keyName}': Percentage must be 0-100%, got "${alphaPercent}%"`);
        return null;
    }
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alphaPercent / 100})`;
}

/**
 * Strictly validates enum options
 */
function validateEnum(value, allowedList, keyName) {
    const cleaned = stripComment(value);
    if (!allowedList.includes(cleaned)) {
        console.error(`[bridge.js] Strict Validation Error on '${keyName}': Expected one of [${allowedList.join(', ')}], got "${cleaned}"`);
        return null;
    }
    return cleaned;
}

/**
 * Parses "GSC regular" into CSS font-family and font-weight/style
 */
function parseFontSpec(raw, registeredFonts, keyName) {
    const cleaned = stripComment(raw);
    const parts = cleaned.split(/\s+/);
    if (parts.length < 1 || !parts[0]) {
        console.error(`[bridge.js] Strict Validation Error on '${keyName}': Missing font name.`);
        return { family: 'sans-serif', weight: 400, style: 'normal' };
    }

    const family = parts[0];
    if (!registeredFonts.has(family)) {
        console.error(`[bridge.js] Strict Validation Error on '${keyName}': Font "${family}" is not registered in /font/registry.txt.`);
    }

    let weight = 400;
    let style = 'normal';

    if (parts.length >= 2) {
        const modifier = parts[1];
        if (VALIDATORS.weightMap[modifier]) {
            weight = VALIDATORS.weightMap[modifier];
        } else if (VALIDATORS.italicWeightMap[modifier]) {
            weight = VALIDATORS.italicWeightMap[modifier];
            style = 'italic';
        } else {
            console.error(`[bridge.js] Strict Validation Error on '${keyName}': Invalid weight/style modifier "${modifier}".`);
        }
    }

    return { family, weight, style };
}

/**
 * 1. Parse /font/registry.txt and inject @font-face rules
 */
async function loadFontRegistry() {
    const registeredFonts = new Set();
    try {
        const res = await fetch(CONFIG.fontRegistryPath);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        const lines = text.split('\n');

        let currentFont = null;
        let subSection = null; // 'Weight' or 'Italic'
        let cssRules = '';

        for (let rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line === '---registry.txt---') continue;

            // Font block boundary: --Title--
            const fontMatch = line.match(/^--([^-]+)--$/);
            if (fontMatch) {
                const title = fontMatch[1].trim();
                if (currentFont === title) {
                    currentFont = null;
                    subSection = null;
                } else {
                    currentFont = title;
                    subSection = null;
                    registeredFonts.add(currentFont);
                }
                continue;
            }

            if (!currentFont) continue;

            // Sub-block boundary: -Weight- or -Italic-
            const subMatch = line.match(/^-([^-]+)-$/);
            if (subMatch) {
                const subName = subMatch[1].trim();
                if (subName !== 'Weight' && subName !== 'Italic') {
                    console.error(`[bridge.js] Font Registry Error: Invalid sub-block "-${subName}-". Expected "-Weight-" or "-Italic-".`);
                    continue;
                }
                subSection = (subSection === subName) ? null : subName;
                continue;
            }

            // Key: Value line
            const colonIdx = line.indexOf(':');
            if (colonIdx === -1) continue;

            const key = line.substring(0, colonIdx).trim();
            const val = stripComment(line.substring(colonIdx + 1));

            if (!val || val === 'XXX') continue;

            const fileUrl = `${CONFIG.fontFolder}${val}`;

            if (!subSection) {
                if (key === 'variable') {
                    cssRules += `
                        @font-face {
                            font-family: '${currentFont}';
                            src: url('${fileUrl}') format('truetype');
                            font-weight: 100 900;
                            font-style: normal;
                            font-display: swap;
                        }`;
                } else if (key === 'italic-variable') {
                    cssRules += `
                        @font-face {
                            font-family: '${currentFont}';
                            src: url('${fileUrl}') format('truetype');
                            font-weight: 100 900;
                            font-style: italic;
                            font-display: swap;
                        }`;
                } else {
                    console.error(`[bridge.js] Font Registry Error under --${currentFont}--: Unexpected key "${key}".`);
                }
            } else if (subSection === 'Weight') {
                if (VALIDATORS.weightMap[key]) {
                    cssRules += `
                        @font-face {
                            font-family: '${currentFont}';
                            src: url('${fileUrl}') format('truetype');
                            font-weight: ${VALIDATORS.weightMap[key]};
                            font-style: normal;
                            font-display: swap;
                        }`;
                } else {
                    console.error(`[bridge.js] Font Registry Error under -Weight-: Invalid key "${key}".`);
                }
            } else if (subSection === 'Italic') {
                if (VALIDATORS.italicWeightMap[key]) {
                    cssRules += `
                        @font-face {
                            font-family: '${currentFont}';
                            src: url('${fileUrl}') format('truetype');
                            font-weight: ${VALIDATORS.italicWeightMap[key]};
                            font-style: italic;
                            font-display: swap;
                        }`;
                } else {
                    console.error(`[bridge.js] Font Registry Error under -Italic-: Invalid key "${key}".`);
                }
            }
        }

        if (cssRules) {
            const styleEl = document.createElement('style');
            styleEl.id = 'easy-font-registry';
            styleEl.textContent = cssRules;
            document.head.appendChild(styleEl);
        }
    } catch (err) {
        console.error('[bridge.js] Failed to load /font/registry.txt:', err);
    }
    return registeredFonts;
}

/**
 * 2. Parse /easy-html/general-layout.txt
 */
async function loadGeneralLayout(registeredFonts) {
    try {
        const res = await fetch(CONFIG.generalLayoutPath);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        const lines = text.split('\n');

        const layout = {
            Colour: {},
            'Nav-Bar-Style': {},
            'Nav-Bar-Features': {},
            Menu: { options: [] },
            Favicon: {}
        };

        let currentSection = null;
        let inMenuOptions = false;

        for (let rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line === '---general-layout.txt---') continue;

            // Section boundary: --Section--
            const secMatch = line.match(/^--([^-]+(?:-[^-]+)*)--$/);
            if (secMatch) {
                const secName = secMatch[1].trim();
                if (currentSection === secName) {
                    currentSection = null;
                    inMenuOptions = false;
                } else if (layout.hasOwnProperty(secName)) {
                    currentSection = secName;
                    inMenuOptions = false;
                } else {
                    console.error(`[bridge.js] General Layout Error: Unknown section "--${secName}--".`);
                }
                continue;
            }

            if (!currentSection) continue;

            // Handle indented menu options list
            if (currentSection === 'Menu' && inMenuOptions) {
                const optMatch = line.match(/^'([^']+)'\s*-\s*(\S+)$/);
                if (optMatch) {
                    layout.Menu.options.push({
                        label: optMatch[1],
                        href: optMatch[2]
                    });
                    continue;
                } else {
                    inMenuOptions = false;
                }
            }

            const colonIdx = line.indexOf(':');
            if (colonIdx === -1) continue;

            const key = line.substring(0, colonIdx).trim();
            const rawVal = line.substring(colonIdx + 1).trim();

            if (currentSection === 'Menu' && key === 'options') {
                inMenuOptions = true;
                continue;
            }

            layout[currentSection][key] = rawVal;
        }

        applyGeneralLayout(layout, registeredFonts);
    } catch (err) {
        console.error('[bridge.js] Failed to load general-layout.txt:', err);
    }
}

/**
 * 3. Build DOM & CSS from validated general-layout object
 */
function applyGeneralLayout(layout, registeredFonts) {
    // --- Colours ---
    const primary = parseHexAlpha(layout.Colour['primary-colour'], 'primary-colour') || 'rgba(255, 255, 255, 1)';
    const secondary = parseHexAlpha(layout.Colour['secondary-colour'], 'secondary-colour') || 'rgba(0, 0, 0, 1)';
    const tertiary = parseHexAlpha(layout.Colour['tertiary-colour'], 'tertiary-colour') || 'rgba(128, 128, 128, 1)';

    document.documentElement.style.setProperty('--primary-colour', primary);
    document.documentElement.style.setProperty('--secondary-colour', secondary);
    document.documentElement.style.setProperty('--tertiary-colour', tertiary);

    // --- Favicon ---
    const favPath = stripComment(layout.Favicon['location']);
    if (favPath) {
        let link = document.querySelector("link[rel~='icon']");
        if (!link) {
            link = document.createElement('link');
            link.rel = 'icon';
            document.head.appendChild(link);
        }
        link.href = favPath;
    }

    // --- Nav-Bar-Style ---
    const navStyleCfg = layout['Nav-Bar-Style'];
    const heightMatch = stripComment(navStyleCfg['height']).match(/^(\d+px)$/);
    if (!heightMatch) console.error(`[bridge.js] Strict Validation Error on 'height': Expected e.g. "100px", got "${navStyleCfg['height']}"`);
    const navHeight = heightMatch ? heightMatch[1] : '80px';

    const navBg = parseHexAlpha(navStyleCfg['colour'], 'Nav-Bar-Style colour') || 'rgba(0, 0, 0, 0.5)';
    
    const blurMatch = stripComment(navStyleCfg['blur']).match(/^(\d{1,3})%$/);
    if (!blurMatch) console.error(`[bridge.js] Strict Validation Error on 'blur': Expected percentage e.g. "50%", got "${navStyleCfg['blur']}"`);
    const blurPx = blurMatch ? (parseInt(blurMatch[1], 10) * 0.4) : 0; // 50% -> 20px blur

    const barStyle = validateEnum(navStyleCfg['style'], VALIDATORS.navStyle, 'style') || 'regular';

    const radMatch = stripComment(navStyleCfg['radius']).match(/^(\d{1,3})%$/);
    if (!radMatch) console.error(`[bridge.js] Strict Validation Error on 'radius': Expected percentage e.g. "0%", got "${navStyleCfg['radius']}"`);
    const radPercent = radMatch ? parseInt(radMatch[1], 10) : 0;
    const radCss = radPercent === 100 ? '9999px' : `${(radPercent / 100) * (parseInt(navHeight, 10) / 2)}px`;

    // --- Nav-Bar-Features ---
    const navFeat = layout['Nav-Bar-Features'];
    const logoSrc = stripComment(navFeat['logo']);
    const logoLoc = validateEnum(navFeat['logo-location'], VALIDATORS.logoLocation, 'logo-location') || 'centre';
    const logoLink = stripQuotes(stripComment(navFeat['logo-link']));

    const hasQuickLink = validateEnum(navFeat['quick-link'], VALIDATORS.yesNo, 'quick-link') === 'yes';
    const qlLoc = validateEnum(navFeat['quick-link-location'], VALIDATORS.quickLinkLocation, 'quick-link-location') || 'right';
    const qlAddress = stripQuotes(stripComment(navFeat['quick-link-address']));
    const qlIcon = stripComment(navFeat['quick-link-icon']);

    const hamLoc = validateEnum(navFeat['hamburger'], VALIDATORS.hamburgerLocation, 'hamburger') || 'left';
    const hamTrans = validateEnum(navFeat['hamburger-transition'], VALIDATORS.yesNo, 'hamburger-transition') === 'yes';
    const menuStyle = validateEnum(navFeat['menu-style'], VALIDATORS.menuStyle, 'menu-style') || 'drop-down';
    const menuTrans = validateEnum(navFeat['menu-transition'], VALIDATORS.menuTransition, 'menu-transition') || 'fall';

    // --- Menu ---
    const menuCfg = layout['Menu'];
    const menuFont = parseFontSpec(menuCfg['font'], registeredFonts, 'Menu font');
    const includeVersion = validateEnum(menuCfg['include-version-number'], VALIDATORS.yesNo, 'include-version-number') === 'yes';
    const versionFont = includeVersion ? parseFontSpec(menuCfg['version-number-font'], registeredFonts, 'version-number-font') : null;

    // Geometry rules for Regular, Semi-detached, and Floating
    let navGeometryCSS = '';
    if (barStyle === 'regular') {
        navGeometryCSS = `
            top: 0; left: 0; width: 100%;
            border-radius: 0 0 ${radCss} ${radCss};
        `;
    } else if (barStyle === 'semi-detached') {
        navGeometryCSS = `
            top: 0; left: 24px; right: 24px; width: calc(100% - 48px);
            border-radius: 0 0 ${radCss} ${radCss};
        `;
    } else if (barStyle === 'floating') {
        navGeometryCSS = `
            top: 16px; left: 24px; right: 24px; width: calc(100% - 48px);
            border-radius: ${radCss};
        `;
    }

    // Menu panel layout & transition CSS
    let panelBaseCSS = '';
    let panelOpenCSS = '';
    if (menuStyle === 'drop-down') {
        panelBaseCSS = `
            position: fixed; top: ${barStyle === 'floating' ? `calc(${navHeight} + 24px)` : navHeight};
            left: ${barStyle === 'regular' ? '0' : '24px'};
            width: ${barStyle === 'regular' ? '100%' : 'calc(100% - 48px)'};
            max-height: 0; overflow: hidden;
        `;
        panelOpenCSS = `max-height: 500px; padding: 24px 32px;`;
    } else if (menuStyle === 'side-bar') {
        const side = hamLoc === 'right' ? 'right: 0;' : 'left: 0;';
        const offscreen = menuTrans === 'right' ? 'translateX(100%)' : 'translateX(-100%)';
        panelBaseCSS = `
            position: fixed; top: 0; ${side} width: 320px; max-width: 85vw; height: 100vh;
            padding: calc(${navHeight} + 32px) 32px 32px;
            transform: ${offscreen};
        `;
        panelOpenCSS = `transform: translateX(0);`;
    } else if (menuStyle === 'fill-screen') {
        const startTransform = {
            fall: 'translateY(-100%)',
            rise: 'translateY(100%)',
            left: 'translateX(-100%)',
            right: 'translateX(100%)'
        }[menuTrans];
        panelBaseCSS = `
            position: fixed; inset: 0; width: 100vw; height: 100vh;
            padding: calc(${navHeight} + 40px) 40px 40px;
            transform: ${startTransform};
        `;
        panelOpenCSS = `transform: translate(0, 0);`;
    }

    // Inject global layout styles
    const layoutStyleEl = document.createElement('style');
    layoutStyleEl.id = 'easy-general-layout-css';
    layoutStyleEl.textContent = `
        * { box-sizing: border-box; }
        body {
            margin: 0;
            background-color: var(--primary-colour);
            color: var(--secondary-colour);
            overflow-x: hidden;
        }
        #easy-navbar {
            position: fixed;
            height: ${navHeight};
            background-color: ${navBg};
            backdrop-filter: blur(${blurPx}px);
            -webkit-backdrop-filter: blur(${blurPx}px);
            z-index: 1000;
            display: flex;
            align-items: center;
            padding: 0 28px;
            ${navGeometryCSS}
        }
        .easy-nav-slot {
            display: flex;
            align-items: center;
            gap: 20px;
            z-index: 1002;
        }
        .easy-nav-left { margin-right: auto; }
        .easy-nav-right { margin-left: auto; }
        .easy-nav-centre {
            position: absolute;
            left: 50%;
            transform: translateX(-50%);
            display: flex;
            align-items: center;
            z-index: 1001;
        }
        .easy-logo-img {
            height: calc(${navHeight} * 0.42);
            width: auto;
            display: block;
        }
        .easy-ql-img {
            height: calc(${navHeight} * 0.34);
            width: calc(${navHeight} * 0.34);
            object-fit: contain;
            display: block;
        }
        .easy-hamburger {
            background: none;
            border: none;
            cursor: pointer;
            width: 26px;
            height: 20px;
            position: relative;
            padding: 0;
        }
        .easy-hamburger span {
            display: block;
            position: absolute;
            left: 0;
            width: 100%;
            height: 2.5px;
            border-radius: 999px;
            background-color: var(--primary-colour);
            ${hamTrans ? 'transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease;' : ''}
        }
        .easy-hamburger span:nth-child(1) { top: 0; }
        .easy-hamburger span:nth-child(2) { top: 8.5px; }
        .easy-hamburger span:nth-child(3) { top: 17px; }
        ${hamTrans ? `
        .easy-hamburger.open span:nth-child(1) { transform: translateY(8.5px) rotate(45deg); }
        .easy-hamburger.open span:nth-child(2) { opacity: 0; }
        .easy-hamburger.open span:nth-child(3) { transform: translateY(-8.5px) rotate(-45deg); }
        ` : ''}

        #easy-menu-panel {
            background-color: ${navBg};
            backdrop-filter: blur(${blurPx}px);
            -webkit-backdrop-filter: blur(${blurPx}px);
            z-index: 999;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            transition: transform 0.4s cubic-bezier(0.4, 0, 0.2, 1), max-height 0.4s cubic-bezier(0.4, 0, 0.2, 1), padding 0.4s ease;
            ${panelBaseCSS}
        }
        #easy-menu-panel.open {
            ${panelOpenCSS}
        }
        .easy-menu-links {
            display: flex;
            flex-direction: column;
            gap: 16px;
        }
        .easy-menu-links a {
            color: var(--primary-colour);
            text-decoration: none;
            font-family: '${menuFont.family}', sans-serif;
            font-weight: ${menuFont.weight};
            font-style: ${menuFont.style};
            font-size: 20px;
            opacity: 0.85;
            transition: opacity 0.2s ease;
        }
        .easy-menu-links a:hover {
            opacity: 1;
        }
        .easy-version-tag {
            margin-top: 24px;
            font-size: 13px;
            color: var(--primary-colour);
            opacity: 0.5;
            ${versionFont ? `
            font-family: '${versionFont.family}', monospace;
            font-weight: ${versionFont.weight};
            font-style: ${versionFont.style};` : ''}
        }
        #easy-page-content {
            padding-top: ${barStyle === 'floating' ? `calc(${navHeight} + 32px)` : navHeight};
            width: 100%;
        }
    `;
    document.head.appendChild(layoutStyleEl);

    // Construct DOM elements
    const navEl = document.createElement('nav');
    navEl.id = 'easy-navbar';

    const leftSlot = document.createElement('div');
    leftSlot.className = 'easy-nav-slot easy-nav-left';

    const centreSlot = document.createElement('div');
    centreSlot.className = 'easy-nav-centre';

    const rightSlot = document.createElement('div');
    rightSlot.className = 'easy-nav-slot easy-nav-right';

    const slotMap = { left: leftSlot, centre: centreSlot, right: rightSlot };

    // 1. Hamburger Button
    const hamBtn = document.createElement('button');
    hamBtn.className = 'easy-hamburger';
    hamBtn.setAttribute('aria-label', 'Toggle Menu');
    hamBtn.innerHTML = '<span></span><span></span><span></span>';
    slotMap[hamLoc].appendChild(hamBtn);

    // 2. Logo
    if (logoSrc) {
        const logoAnchor = document.createElement('a');
        logoAnchor.href = logoLink || '/index.html';
        const logoImg = document.createElement('img');
        logoImg.src = logoSrc;
        logoImg.alt = 'Logo';
        logoImg.className = 'easy-logo-img';
        logoAnchor.appendChild(logoImg);
        slotMap[logoLoc].appendChild(logoAnchor);
    }

    // 3. Quick Link
    if (hasQuickLink && qlAddress && qlIcon) {
        const qlAnchor = document.createElement('a');
        qlAnchor.href = qlAddress;
        qlAnchor.target = '_blank';
        qlAnchor.rel = 'noopener noreferrer';
        const qlImg = document.createElement('img');
        qlImg.src = qlIcon;
        qlImg.alt = 'Quick Link';
        qlImg.className = 'easy-ql-img';
        qlAnchor.appendChild(qlImg);
        slotMap[qlLoc].appendChild(qlAnchor);
    }

    navEl.appendChild(leftSlot);
    navEl.appendChild(centreSlot);
    navEl.appendChild(rightSlot);

    // Menu Panel
    const menuPanel = document.createElement('div');
    menuPanel.id = 'easy-menu-panel';

    const linksWrap = document.createElement('div');
    linksWrap.className = 'easy-menu-links';
    layout.Menu.options.forEach(opt => {
        const a = document.createElement('a');
        a.href = opt.href;
        a.textContent = opt.label;
        linksWrap.appendChild(a);
    });
    menuPanel.appendChild(linksWrap);

    if (includeVersion) {
        const verEl = document.createElement('div');
        verEl.className = 'easy-version-tag';
        verEl.textContent = 'v--.--';
        menuPanel.appendChild(verEl);
        fetchRepoVersion(verEl);
    }

    hamBtn.addEventListener('click', () => {
        hamBtn.classList.toggle('open');
        menuPanel.classList.toggle('open');
    });

    document.body.prepend(menuPanel);
    document.body.prepend(navEl);
}

/**
 * Fetches live repository commit count to generate auto-updating vXX.XX tag
 */
async function fetchRepoVersion(targetEl) {
    try {
        const res = await fetch(`https://api.github.com/repos/${CONFIG.githubRepo}/commits?per_page=1`);
        if (!res.ok) return;
        const linkHeader = res.headers.get('Link');
        let totalCommits = 1;
        if (linkHeader) {
            const match = linkHeader.match(/page=(\d+)>;\s*rel="last"/);
            if (match) totalCommits = parseInt(match[1], 10);
        }
        const major = String(Math.floor(totalCommits / 100)).padStart(2, '0');
        const minor = String(totalCommits % 100).padStart(2, '0');
        targetEl.textContent = `v${major}.${minor}`;
    } catch (e) {
        targetEl.textContent = 'v01.00';
    }
}

/**
 * 4. Resolves current HTML route to its matching /easy-html/<page>.txt file
 */
function resolvePageTxtPath() {
    let path = window.location.pathname;
    if (path.endsWith('/')) {
        path += 'index.html';
    }
    const fileName = path.split('/').pop() || 'index.html';
    const baseName = fileName.replace(/\.html$/i, '') || 'index';
    return `${CONFIG.easyHtmlFolder}${baseName}.txt`;
}

/**
 * Bootstrap sequence
 */
async function initEasyHtml() {
    const registeredFonts = await loadFontRegistry();
    await loadGeneralLayout(registeredFonts);

    let mainContainer = document.getElementById('easy-page-content');
    if (!mainContainer) {
        mainContainer = document.createElement('main');
        mainContainer.id = 'easy-page-content';
        document.body.appendChild(mainContainer);
    }

    const pageTxtUrl = resolvePageTxtPath();
    console.info(`[bridge.js] Ready to parse page file: ${pageTxtUrl}`);
}

document.addEventListener('DOMContentLoaded', initEasyHtml);
