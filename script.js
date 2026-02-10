tailwind.config = {
    theme: {
        extend: {
            colors: {
                zinc: { 850: '#1f1f22', 950: '#09090b' },
                'vial-accent': 'var(--accent)',
                'card-bg': 'var(--card-bg)',
                'card-text': 'var(--card-text)',
            },
            boxShadow: {
                'glow': '0 0 20px -5px var(--accent)',
            }
        }
    }
}

// --- GLOBAL THEME LOGIC ---
function updateTheme(type, val) {
    const root = document.documentElement;
    if (type === 'accent') root.style.setProperty('--accent', val);
    if (type === 'bg') root.style.setProperty('--card-bg', val);
    if (type === 'text') root.style.setProperty('--card-text', val);
    if (type === 'font') {
        const card = document.getElementById('product-card');
        card.classList.remove('font-inter', 'font-oswald', 'font-playfair', 'font-mono');
        card.classList.add(val);
    }
}

// --- Global State ---
let activeBlock = null;
let activeElement = null;
let selectedBlocks = new Set(); // Multi-select support for Blocks
let selectedElements = new Set(); // Multi-select support for Inner Component Elements


// --- AUTO-SAVE SYSTEM ---
const AUTOSAVE_KEY = 'dailyrx_project_autosave';
let autoSaveTimer = null;

// Debounced auto-save function
function triggerAutoSave() {
    // console.log('Auto-save triggered...');
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
        saveProjectToStorage();
    }, 1000); // Wait 1 second after last change before saving
}

// Set up MutationObserver to catch ALL changes (text, attributes, DOM structure)
function setupAutoSaveObserver() {
    const card = document.getElementById('product-card');
    if (!card) return;

    // Disconnect existing if any (to be safe, though not storing reference globally here)
    // We rely on single initialization on load.

    const observer = new MutationObserver((mutations) => {
        // Just trigger auto-save on any mutation
        triggerAutoSave();
    });

    observer.observe(card, {
        childList: true,
        attributes: true,
        item: true,
        characterData: true,
        subtree: true
    });

    console.log('Auto-save observer attached to product-card');
}

// Save current project state to localStorage
function saveProjectToStorage() {
    try {
        const card = document.getElementById('product-card');
        if (!card) return;

        const projectData = {
            html: card.innerHTML,
            theme: {
                bg: document.documentElement.style.getPropertyValue('--card-bg'),
                text: document.documentElement.style.getPropertyValue('--card-text'),
                accent: document.documentElement.style.getPropertyValue('--accent')
            },
            filename: document.getElementById('filename-input')?.value || '',
            timestamp: Date.now()
        };

        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(projectData));
        console.log('Project auto-saved at', new Date().toLocaleTimeString());
    } catch (e) {
        console.warn('Auto-save failed:', e);
    }
}

// Load project from localStorage
function loadProjectFromStorage() {
    try {
        const saved = localStorage.getItem(AUTOSAVE_KEY);
        if (!saved) return false;

        const projectData = JSON.parse(saved);
        const card = document.getElementById('product-card');
        if (!card || !projectData.html) return false;

        // Restore the HTML content
        card.innerHTML = projectData.html;

        // Restore theme
        if (projectData.theme.bg) updateTheme('bg', projectData.theme.bg);
        if (projectData.theme.text) updateTheme('text', projectData.theme.text);
        if (projectData.theme.accent) updateTheme('accent', projectData.theme.accent);

        // Restore filename
        if (projectData.filename) {
            const filenameInput = document.getElementById('filename-input');
            if (filenameInput) filenameInput.value = projectData.filename;
        }

        // Re-attach listeners to all blocks
        card.querySelectorAll('.builder-block').forEach(block => {
            attachListeners(block);
            initDrag(block);
        });

        // Re-initialize image resize handles
        card.querySelectorAll('[class*="group/img"]').forEach(container => {
            if (container.querySelector('img')) {
                initImageResize(container);
            }
        });

        console.log('Project restored from auto-save (saved at', new Date(projectData.timestamp).toLocaleTimeString(), ')');
        return true;
    } catch (e) {
        console.warn('Failed to restore project:', e);
        return false;
    }
}

// Clear saved project
function clearSavedProject() {
    localStorage.removeItem(AUTOSAVE_KEY);
    console.log('Saved project cleared');
}

// Hook into page unload to ensure final save
window.addEventListener('beforeunload', () => {
    saveProjectToStorage();
});

// Capture text changes in contenteditable and inputs
document.addEventListener('input', (e) => {
    if (e.target.isContentEditable || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
        triggerAutoSave();
    }
});

// --- Shortcuts ---
function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        // Ignore if typing in a text field
        if (e.target.isContentEditable || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

        if (e.key === 'Delete' || e.key === 'Backspace') {
            deleteBlock();
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
            e.preventDefault();
            undo();
        }
        // Ctrl+Y or Ctrl+Shift+Z for Redo
        if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
            e.preventDefault();
            redo();
        }
        if (e.key === 'Escape') {
            deselectAll({ target: document.body });
        }
    });
}

function selectBlock(block, targetElement = null) {
    // Check for Multi-Select (Shift Key)
    if (window.event && window.event.shiftKey) {
        if (selectedBlocks.has(block)) {
            selectedBlocks.delete(block);
            block.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2');
        } else {
            selectedBlocks.add(block);
            block.classList.add('ring-2', 'ring-blue-500', 'ring-offset-2');
        }
        // If we are multi-selecting, we don't set a single activeBlock for styling context yet
        // But we might want to keep the last one as "primary"
        activeBlock = block;
        return;
    }

    // Standard Single Select
    // Clear previous
    if (activeBlock) activeBlock.classList.remove('is-selected');
    selectedBlocks.forEach(b => b.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2'));
    selectedBlocks.clear();

    if (activeElement) activeElement.classList.remove('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2');

    activeBlock = block;
    activeBlock.classList.add('is-selected');
    selectedBlocks.add(block); // Add primary to set

    // If targetElement is provided and is not the block itself, select it
    if (targetElement && targetElement !== block && !targetElement.classList.contains('builder-block')) {
        activeElement = targetElement;
        activeElement.classList.add('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2');
    } else {
        activeElement = null;
    }

    updateSidebar();
}



function updateImageSrc(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = e => {
            const img = input.parentElement.querySelector('img');
            // Check for direct img child first
            if (img) {
                img.src = e.target.result;
                initImageResize(input.parentElement);
            } else {
                // Fallback: Set as background image of the container
                // This enables "Edit Background Image" for blocks without img tags
                input.parentElement.style.backgroundImage = `url(${e.target.result})`;
                input.parentElement.style.backgroundSize = 'cover';
                input.parentElement.style.backgroundPosition = 'center';
            }
        };
        reader.readAsDataURL(input.files[0]);
    }
}

function savePNG() {
    return new Promise((resolve, reject) => {
        document.body.classList.add('is-exporting');
        deselectAll({ target: document.body });
        const node = document.getElementById('card-container');
        node.style.border = 'none';

        // Convert drop-shadow to box-shadow temporarily for better html2canvas support
        const images = document.querySelectorAll('#product-card img');
        const originalShadows = [];
        images.forEach((img, i) => {
            originalShadows[i] = img.style.boxShadow;
            if (img.classList.contains('drop-shadow-2xl')) {
                img.style.boxShadow = '0 25px 50px -12px rgba(0, 0, 0, 0.5)';
            } else if (img.classList.contains('drop-shadow-lg')) {
                img.style.boxShadow = '0 10px 25px -5px rgba(0, 0, 0, 0.3)';
            }
        });

        // Sanitize modern color functions that html2canvas cannot parse
        const colorRestoreData = [];
        const productCard = document.getElementById('product-card');
        const allElements = productCard.querySelectorAll('*');

        const unsupportedColorPattern = /\b(color|oklch|lab|lch|hwb|color-mix)\s*\(/i;
        const colorProperties = ['color', 'backgroundColor', 'borderColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor', 'textDecorationColor', 'caretColor', 'boxShadow'];

        allElements.forEach((el, idx) => {
            const computed = window.getComputedStyle(el);
            const restoreInfo = { element: el, props: {} };
            let needsRestore = false;

            colorProperties.forEach(prop => {
                const value = computed[prop];
                if (value && unsupportedColorPattern.test(value)) {
                    restoreInfo.props[prop] = el.style[prop] || '';
                    needsRestore = true;

                    if (prop === 'color') el.style.color = 'inherit';
                    else if (prop === 'backgroundColor') el.style.backgroundColor = 'transparent';
                    else if (prop.includes('border') || prop === 'outlineColor') el.style[prop] = 'transparent';
                    else if (prop === 'boxShadow') el.style.boxShadow = 'none';
                    else el.style[prop] = 'inherit';
                }
            });

            if (needsRestore) colorRestoreData.push(restoreInfo);
        });

        html2canvas(productCard, {
            scale: 4, // High Resolution
            backgroundColor: null,
            useCORS: true,
            allowTaint: true,
            logging: false
        }).then(canvas => {
            // Restore shadows
            images.forEach((img, i) => { img.style.boxShadow = originalShadows[i]; });

            // Restore sanitized color properties
            colorRestoreData.forEach(data => {
                Object.keys(data.props).forEach(prop => {
                    data.element.style[prop] = data.props[prop];
                });
            });

            // Use Blob for proper file download with correct filename
            canvas.toBlob(function (blob) {
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                const filename = (document.getElementById('filename-input').value || 'card').replace(/[^a-zA-Z0-9_-]/g, '_');
                link.download = filename + '@4x.png';
                link.href = url;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url); // Clean up

                document.body.classList.remove('is-exporting');
                node.style.border = '';
                resolve(); // Resolve promise when done
            }, 'image/png', 1.0);
        }).catch(err => {
            // Restore shadows
            images.forEach((img, i) => { img.style.boxShadow = originalShadows[i]; });

            // Restore sanitized color properties
            colorRestoreData.forEach(data => {
                Object.keys(data.props).forEach(prop => {
                    data.element.style[prop] = data.props[prop];
                });
            });
            console.error(err);
            reject(err);
        });
    });
}

// --- Block Style Logic ---

function setStyle(prop, val) {
    if (prop === 'delete') {
        deleteBlock();
        return;
    }

    // Determine targets: Multi-selection or Single Active
    let targets = new Set();

    // Priority 1: Multi-Elements
    if (selectedElements.size > 0) {
        selectedElements.forEach(el => targets.add(el));
    }
    // Priority 2: Multi-Blocks (if no elements selected)
    else if (selectedBlocks.size > 0) {
        selectedBlocks.forEach(blk => targets.add(blk));
    }
    // Priority 3: Single Active Logic
    else if (activeElement) {
        targets.add(activeElement);
    } else if (activeBlock) {
        targets.add(activeBlock);
    } else {
        targets.add(document.getElementById('product-card'));
    }

    if (targets.size === 0) return;

    targets.forEach(target => {
        // Helper to toggle tailwind classes
        const toggleClass = (classes, prefix) => {
            classes.forEach(c => target.classList.remove(c));
            if (val) target.classList.add(val);
        };

        // Helper for direct style
        const setCss = (p, v) => { target.style[p] = v; };

        // --- Colors ---
        if (prop === 'color') setCss('color', val);
        if (prop === 'bgColor') {
            if (val === 'transparent') {
                target.style.background = 'transparent';
            } else {
                // Determine targets
                let targets = new Set();
                if (selectedElements.size > 0) selectedElements.forEach(el => targets.add(el));
                else if (selectedBlocks.size > 0) selectedBlocks.forEach(blk => targets.add(blk));
                else if (activeElement) targets.add(activeElement);
                else if (activeBlock) targets.add(activeBlock);

                targets.forEach(t => {
                    // Remove existing Tailwind background and gradient classes to prevent conflicts
                    const cls = Array.from(t.classList);
                    cls.forEach(c => {
                        if (c.startsWith('bg-') || c.startsWith('from-') || c.startsWith('to-') || c.startsWith('via-')) {
                            t.classList.remove(c);
                        }
                    });
                    t.style.backgroundColor = val;
                });
            }
            target.style.backgroundImage = ''; // Clear gradient if solid color set
        }
        if (prop === 'borderColor') setCss('borderColor', val);

        // --- Borders ---
        if (prop === 'borderWidth') {
            // Fix: Relax strict check so '0' or '0px' works
            target.style.borderStyle = (val === '0px' || val === '0') ? 'none' : 'solid';
            target.style.borderWidth = val;
        }
        if (prop === 'radius') {
            // Expanded Radius Options
            const radii = ['rounded-none', 'rounded-sm', 'rounded', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full'];
            // Remove existing rounded classes from target
            radii.forEach(r => target.classList.remove(r));

            // Also remove inline border-radius if any
            target.style.borderRadius = '';

            // Apply new class or inline style
            if (radii.includes(val)) {
                target.classList.add(val);
                if (val !== 'rounded-none') target.classList.add('overflow-hidden');
                else target.classList.remove('overflow-hidden');
            } else {
                target.style.borderRadius = val;
                target.style.overflow = (val === '0px' || val === '0') ? '' : 'hidden';
            }

            // Try to apply to image first if it's an image block, otherwise apply to target
            // Note for bulk: if target IS a block with an image, we try to style the image too.
            const img = target.querySelector('img');
            if (img && target.classList.contains('builder-block')) {
                radii.forEach(r => img.classList.remove(r));
                img.style.borderRadius = '';
                if (radii.includes(val)) img.classList.add(val);
                else img.style.borderRadius = val;
            }
        }

        // --- Typography ---
        if (prop === 'font') {
            const fonts = [
                'font-inter', 'font-roboto', 'font-opensans', 'font-lato', 'font-montserrat', 'font-poppins',
                'font-raleway', 'font-dmsans', 'font-nunito', 'font-work-sans', 'font-manrope', 'font-outfit',
                'font-urbanist', 'font-albert-sans', 'font-josefin-sans', 'font-quicksand', 'font-dosis',
                'font-kanit', 'font-exo2', 'font-syne', 'font-space-grotesk', 'font-darker-grotesque',
                'font-playfair', 'font-libre-baskerville', 'font-cormorant', 'font-cinzel', 'font-bebas',
                'font-oswald', 'font-mono', 'font-fira-code', 'font-ibm-mono'
            ];
            target.classList.remove(...fonts);
            if (val) target.classList.add(val);
        }
        if (prop === 'align') {
            target.classList.remove('text-left', 'text-center', 'text-right');
            if (val) target.classList.add(val);
        }
        if (prop === 'fontWeight') {
            const weights = ['font-light', 'font-normal', 'font-medium', 'font-bold', 'font-extrabold', 'font-black'];
            weights.forEach(w => target.classList.remove(w));
            if (val) target.classList.add(val);
        }
        if (prop === 'fontSize') {
            const sizes = ['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-4xl', 'text-5xl', 'text-6xl', 'text-7xl', 'text-8xl', 'text-9xl'];
            sizes.forEach(s => target.classList.remove(s));
            if (val) target.classList.add(val);
        }
        if (prop === 'tracking') {
            const tracks = ['tracking-tighter', 'tracking-tight', 'tracking-normal', 'tracking-wide', 'tracking-widest'];
            tracks.forEach(t => target.classList.remove(t));
            if (val) target.classList.add(val);
        }
        if (prop === 'transform') {
            target.classList.remove('uppercase', 'lowercase', 'capitalize');
            if (val) target.classList.add(val);
        }

        // --- Spacing (Margins) ---
        if (prop === 'marginTop') setCss('marginTop', val);
        if (prop === 'marginBottom') setCss('marginBottom', val);
        if (prop === 'marginLeft') setCss('marginLeft', val);
        if (prop === 'marginRight') setCss('marginRight', val);
    });
}

function setCustomGradient() {
    if (!activeBlock && selectedBlocks.size === 0 && selectedElements.size === 0) return;

    // Determine targets
    let targets = new Set();
    if (selectedElements.size > 0) selectedElements.forEach(el => targets.add(el));
    else if (selectedBlocks.size > 0) selectedBlocks.forEach(blk => targets.add(blk));
    else if (activeElement) targets.add(activeElement);
    else if (activeBlock) targets.add(activeBlock);

    const start = document.getElementById('grad-start-color').value;
    const end = document.getElementById('grad-end-color').value;
    const dir = document.getElementById('grad-direction').value;

    targets.forEach(target => {
        const cls = Array.from(target.classList);
        cls.forEach(c => {
            if (c.startsWith('bg-gradient') || c.startsWith('from-') || c.startsWith('to-') || c.startsWith('via-') || c === 'bg-neutral-900' || c === 'bg-transparent') {
                target.classList.remove(c);
            }
        });

        target.style.backgroundImage = `linear-gradient(${dir}, ${start}, ${end})`;
        target.style.backgroundSize = 'cover';
    });
}

function setGradient(gradientClass) {
    if (!activeBlock && selectedBlocks.size === 0 && selectedElements.size === 0) return;

    let targets = new Set();
    if (selectedElements.size > 0) selectedElements.forEach(el => targets.add(el));
    else if (selectedBlocks.size > 0) selectedBlocks.forEach(blk => targets.add(blk));
    else if (activeElement) targets.add(activeElement);
    else if (activeBlock) targets.add(activeBlock);

    targets.forEach(target => {
        // Clear conflicting backgrounds
        target.style.background = '';
        target.style.backgroundImage = '';

        const cls = Array.from(target.classList);
        cls.forEach(c => {
            if (c.startsWith('bg-gradient') || c.startsWith('from-') || c.startsWith('to-') || c.startsWith('bg-')) {
                target.classList.remove(c);
            }
        });

        target.classList.add('bg-gradient-to-br'); // Ensure base class
        gradientClass.split(' ').forEach(c => target.classList.add(c));
    });
}

function setPattern(p) {
    if (!activeBlock && selectedBlocks.size === 0 && selectedElements.size === 0) return;

    let targets = new Set();
    if (selectedElements.size > 0) selectedElements.forEach(el => targets.add(el));
    else if (selectedBlocks.size > 0) selectedBlocks.forEach(blk => targets.add(blk));
    else if (activeElement) targets.add(activeElement);
    else if (activeBlock) targets.add(activeBlock);

    const patterns = {
        'dots': 'radial-gradient(#4b5563 1px, transparent 1px)',
        'grid': 'linear-gradient(to right, #4b5563 1px, transparent 1px), linear-gradient(to bottom, #4b5563 1px, transparent 1px)',
        'noise': 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'noiseFilter\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.65\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23noiseFilter)\' opacity=\'0.05\'/%3E%3C/svg%3E")'
    };

    targets.forEach(target => {
        target.style.backgroundImage = patterns[p];
        if (p === 'dots') target.style.backgroundSize = '20px 20px';
        if (p === 'grid') target.style.backgroundSize = '40px 40px';
    });
}

// --- Standard Logic (Drag, Select, Etc) ---
function initDrag(block) {
    if (block.querySelector('.drag-handle')) return;
    const handle = document.createElement('div');
    handle.className = 'drag-handle';
    handle.innerHTML = '<i class="fa-solid fa-grip-vertical"></i>';
    block.appendChild(handle);

    handle.addEventListener('mousedown', () => { block.setAttribute('draggable', 'true'); });
    handle.addEventListener('mouseup', () => { block.setAttribute('draggable', 'false'); });
    block.addEventListener('dragend', () => {
        block.setAttribute('draggable', 'false');
        block.classList.remove('opacity-50');
        document.querySelectorAll('.builder-block').forEach(b => b.style.borderTop = '');
    });
    block.addEventListener('dragstart', (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', null);
        window.dragSrcEl = block;
        block.classList.add('opacity-50');
    });
    block.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; return false; });
    block.addEventListener('dragenter', function (e) { if (this !== window.dragSrcEl) this.style.borderTop = '2px solid var(--accent)'; });
    block.addEventListener('dragleave', function () { this.style.borderTop = ''; });
    block.addEventListener('drop', function (e) {
        e.stopPropagation();
        this.style.borderTop = '';
        if (window.dragSrcEl !== this) {
            this.parentNode.insertBefore(window.dragSrcEl, this);
            // Re-attach listeners to ensure everything is bound correctly after move
            enhanceImageControls(window.dragSrcEl);
        }
        return false;
    });
}

// --- Sidebar Logic ---
function updateSidebar() {
    const sidebar = document.getElementById('pro-sidebar');
    const emptyState = document.getElementById('sidebar-empty');
    const controls = document.getElementById('sidebar-controls');
    const sidebarHeader = sidebar.querySelector('.sidebar-header span:last-child');

    if (!sidebar) return;

    if (!activeBlock && !activeElement) {
        // Show Card Globals
        emptyState.classList.add('hidden');
        controls.classList.remove('hidden');
        if (sidebarHeader) sidebarHeader.innerHTML = '<span class="text-[10px] text-vial-accent uppercase tracking-wide font-bold">CARD GLOBALS</span>';
    } else {
        emptyState.classList.add('hidden');
        controls.classList.remove('hidden');

        if (activeElement) {
            let name = activeElement.tagName.toLowerCase();
            if (activeElement.classList.contains('fa-solid')) name = 'icon';
            else if (activeElement.classList.length > 0) name += '.' + activeElement.classList[0].substring(0, 10);
            if (name.length > 20) name = name.substring(0, 18) + '...';
            if (sidebarHeader) sidebarHeader.innerHTML = `<span class="bg-blue-500/20 text-blue-400 px-1 rounded uppercase text-[10px] tracking-wide">${name}</span>`;
        } else {
            if (sidebarHeader) sidebarHeader.innerHTML = '<span class="text-[10px] text-neutral-500 uppercase tracking-wide">BLOCK</span>';
        }
    }

    const target = activeElement || activeBlock || document.getElementById('product-card');
    const secType = document.getElementById('section-typography');
    const secLayout = document.getElementById('section-layout');
    const secAppear = document.getElementById('section-appearance');
    const labelBg = document.getElementById('label-bg');

    // Context Detection
    const tagName = target.tagName;
    const isIcon = tagName === 'I' || target.classList.contains('fa-solid') || target.classList.contains('fa-regular') || target.classList.contains('fa-brands');
    let isText = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'LI', 'A', 'BLOCKQUOTE', 'B', 'STRONG', 'EM', 'U', 'SMALL'].includes(tagName);

    // Distinguish "Shape" Spans (dots, lines) from Text Spans
    // If it's a span/div with no text but has dimensions/bg, treat as shape
    if ((tagName === 'SPAN' || tagName === 'DIV') && target.textContent.trim().length === 0 && (target.classList.contains('rounded-full') || target.style.width || target.classList.contains('w-2'))) {
        isText = false;
    }
    // Explicitly treat the product sidebar as a shape/container for coloring
    if (target.classList.contains('product-sidebar')) {
        isText = false;
    }

    if (activeBlock && !activeElement) {
        // Block Selected -> Show Layout & Appearance, Hide Type
        if (secType) secType.style.display = 'none';
        if (secAppear) {
            secAppear.style.display = 'block';
            if (labelBg) labelBg.innerText = 'Card Background';
        }
    }
    else if (!activeBlock && !activeElement) {
        // Card Global Selected
        if (secType) secType.style.display = 'block'; // Font applies to card
        if (secAppear) {
            secAppear.style.display = 'block';
            if (labelBg) labelBg.innerText = 'Card Background';
        }
        if (secLayout) secLayout.style.display = 'none'; // No margins for card
    }
    else if (isText || isIcon) {
        // Text/Icon Selected -> Show Type
        if (secType) secType.style.display = 'block';
        if (secAppear) {
            // Optional: Keep appearance for background highlights, but maybe minimize it
            secAppear.style.display = 'block';
            if (labelBg) labelBg.innerText = isIcon ? 'Icon Background' : 'Text Highlight';
        }
    }
    else {
        // Shape/Image Selected -> Hide Type, Show Appearance
        if (secType) secType.style.display = 'none';
        if (secAppear) {
            secAppear.style.display = 'block';
            if (labelBg) labelBg.innerText = 'Shape Fill / Color';
        }
    }

    // --- Sync Values ---

    // Width
    const widthSelect = document.getElementById('prop-width');
    if (widthSelect) {
        // Reset
        widthSelect.value = "100";
        if (target.classList.contains('w-full')) widthSelect.value = '100';
        else if (target.classList.contains('w-1/2') || target.classList.contains('md:w-1/2')) widthSelect.value = '50';
        else if (target.classList.contains('w-1/3')) widthSelect.value = '33';
        else if (target.classList.contains('w-1/4')) widthSelect.value = '25';
    }

    // Alignment
    if (target.classList.contains('text-center')) setActiveAlign('center');
    else if (target.classList.contains('text-right')) setActiveAlign('right');
    else setActiveAlign('left');

    const glassToggle = document.getElementById('prop-glass');
    if (glassToggle) glassToggle.checked = target.classList.contains('glass-effect');

    const gridControls = document.getElementById('grid-controls');
    // Hide grid controls if selecting a specific element inside, UNLESS that element is itself a grid
    const isGrid = target.classList.contains('grid') || target.classList.contains('flex');

    if (gridControls) {
        if (isGrid) gridControls.classList.remove('hidden');
        else if (activeElement && !isGrid) gridControls.classList.add('hidden');
        else if (!activeElement && (activeBlock.classList.contains('grid') || activeBlock.querySelector('.grid'))) gridControls.classList.remove('hidden');
        else gridControls.classList.add('hidden');
    }

    // --- Image Studio Logic in Sidebar ---
    const imgSection = document.getElementById('section-image-studio');

    // Detect if we're selecting an image container using robust className check
    let isImgContainer = false;
    if (activeElement) {
        // Check if it's an IMG tag
        if (activeElement.tagName === 'IMG') {
            isImgContainer = true;
        }
        // Check if element has group/img class (use className.includes since classList.contains doesn't work with slashes)
        else if (activeElement.className && typeof activeElement.className === 'string' && activeElement.className.includes('group/img')) {
            isImgContainer = true;
        }
        // Check if we're inside an image container by traversing up
        else {
            let current = activeElement.parentElement;
            while (current && current !== document.body) {
                if (current.className && typeof current.className === 'string' && current.className.includes('group/img')) {
                    isImgContainer = true;
                    break;
                }
                // Also check for file input pattern
                if (current.querySelector && current.querySelector('input[type="file"][accept*="image"]') && current.querySelector('img')) {
                    isImgContainer = true;
                    break;
                }
                current = current.parentElement;
            }
        }
    }

    if (imgSection) {
        if (isImgContainer) {
            imgSection.classList.remove('hidden');
            // Hide Typography section entirely if image is selected to reduce clutter
            if (secType) secType.style.display = 'none';
        } else {
            imgSection.classList.add('hidden');
        }
    }
}

function setActiveAlign(align) {
    document.querySelectorAll('.align-btn').forEach(btn => btn.classList.remove('active'));
    const btn = document.getElementById(`align-${align}`);
    if (btn) btn.classList.add('active');
}

// --- Grid Layout Actions ---
function swapGridColumns() {
    if (!activeBlock || !activeBlock.classList.contains('grid')) return;
    const cols = Array.from(activeBlock.children);
    if (cols.length < 2) return;

    // Simple swap of first two children
    activeBlock.insertBefore(cols[1], cols[0]);
}

function toggleGridGap() {
    if (!activeBlock || !activeBlock.classList.contains('grid')) return;

    if (activeBlock.classList.contains('gap-8')) {
        activeBlock.classList.remove('gap-8');
        activeBlock.classList.add('gap-4');
    } else if (activeBlock.classList.contains('gap-4')) {
        activeBlock.classList.remove('gap-4');
        activeBlock.classList.add('gap-0');
    } else {
        activeBlock.classList.remove('gap-0');
        activeBlock.classList.add('gap-8');
    }
}

function toggleGridAlign() {
    if (!activeBlock || !activeBlock.classList.contains('grid')) return;
    if (activeBlock.classList.contains('items-center')) {
        activeBlock.classList.remove('items-center');
        activeBlock.classList.add('items-start');
    } else {
        activeBlock.classList.remove('items-start');
        activeBlock.classList.add('items-center');
    }
}

function ungroupGrid() {
    if (!activeBlock || !activeBlock.classList.contains('grid')) return;

    // Create two new blocks from the children
    const cols = Array.from(activeBlock.children);
    if (cols.length < 2) return;

    const parent = activeBlock.parentNode;

    cols.forEach(col => {
        const div = document.createElement('div');
        div.className = 'builder-block w-full p-8 border border-transparent hover:border-white/10 relative';
        div.innerHTML = col.innerHTML;
        // If col had specific background, transfer it? 
        // For now, simple content extraction
        parent.insertBefore(div, activeBlock);
        attachListeners(div);
        initDrag(div);

        // Check for images and re-init handlers
        const imgInput = div.querySelector('input[type="file"]');
        if (imgInput) imgInput.setAttribute('onchange', 'updateImageSrc(this)');
        const logoGroup = div.querySelector('.group\\/logo');
        if (logoGroup) logoGroup.setAttribute('onclick', 'triggerUpload(this)');
        const imgGroup = div.querySelector('.group\\/img');
        if (imgGroup) imgGroup.setAttribute('onclick', 'triggerUpload(this)');
    });

    activeBlock.remove();
    activeBlock = null;
    activeElement = null; // Clear activeElement too
    updateSidebar();
}

// --- Image Controls Enhancer ---
function enhanceImageControls(scope) {
    const containers = scope.querySelectorAll('.group\\/img, .group\\/logo');
    containers.forEach(container => {
        // Remove old onclicks to prevent conflict
        container.removeAttribute('onclick');

        // Check if button exists
        if (container.querySelector('.img-action-btn')) return;

        // Create overlay container if needed
        let overlay = container.querySelector('.absolute.inset-0');
        // We actually want a distinct controls layer to not interfere with existing overlays

        const controlsDiv = document.createElement('div');
        controlsDiv.className = 'image-control-btn absolute top-2 right-2 flex gap-1 z-30 opacity-0 group-hover/img:opacity-100 transition-opacity duration-200';

        const replaceBtn = document.createElement('button');
        replaceBtn.className = 'w-8 h-8 rounded bg-black/60 text-white hover:bg-vial-accent flex items-center justify-center backdrop-blur-sm border border-white/10 shadow-lg';
        replaceBtn.innerHTML = '<i class="fa-solid fa-camera"></i>';
        replaceBtn.title = 'Replace Image';
        replaceBtn.onclick = (e) => {
            e.stopPropagation();
            triggerUpload(container);
        };

        // Add Edit Props Button
        const editBtn = document.createElement('button');
        editBtn.className = 'w-8 h-8 rounded bg-black/60 text-white hover:bg-vial-accent flex items-center justify-center backdrop-blur-sm border border-white/10 shadow-lg';
        editBtn.innerHTML = '<i class="fa-solid fa-sliders"></i>';
        editBtn.title = 'Edit Style';
        editBtn.onclick = (e) => {
            e.stopPropagation();
            selectBlock(container.closest('.builder-block'), container);
            updateSidebar();
        };

        controlsDiv.appendChild(replaceBtn);
        // controlsDiv.appendChild(editBtn); // Selection via click on container is enough

        container.appendChild(controlsDiv);

        controlsDiv.appendChild(replaceBtn);
        container.appendChild(controlsDiv);

        // Ensure parent relative positioning
        if (window.getComputedStyle(container).position === 'static') {
            container.classList.add('relative');
        }
    });
}

document.addEventListener('DOMContentLoaded', () => {
    // Try to restore from auto-save first
    const restored = loadProjectFromStorage();

    // If not restored, just initialize existing blocks
    if (!restored) {
        document.querySelectorAll('.builder-block').forEach(b => { attachListeners(b); initDrag(b); });
    }

    setupKeyboardShortcuts();
    setupAutoSaveObserver();
});

function attachListeners(block) {
    block.addEventListener('click', (e) => {
        // Allow Interaction with our new buttons
        if (e.target.closest('button') || e.target.closest('.image-control-btn')) return;

        if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

        // --- Handle ContentEditable vs Object Selection ---
        const isContentEditable = e.target.isContentEditable;
        const isShift = e.shiftKey;

        // NEW: Check if clicking the Sidebar Container explicitly
        // We added a specific class to the template generation to make this easier: 'product-sidebar'
        const sidebarContainer = e.target.closest('.product-sidebar');
        if (sidebarContainer && !isContentEditable) {
            e.stopPropagation();
            selectBlock(block, sidebarContainer, e);
            return;
        }

        // 1. Shift-Click (Multi-Select): ALWAYS prevent text editing focus
        if (isContentEditable && isShift) {
            e.preventDefault();
            e.target.blur(); // Force blur if browser focused it on mousedown
        }

        // 2. Normal Click: Implement "Select First, Edit Second"
        // If clicking an unselected text element, we want to select the OBJECT, not the text
        if (isContentEditable && !isShift) {
            // Check if this specific element is already the "focused" active element
            if (activeElement !== e.target && !selectedElements.has(e.target)) {
                e.preventDefault();
                e.target.blur();
            }
            // If it IS activeElement, we do nothing -> allow browser default (caret placement)
        }

        e.stopPropagation();
        // Pass the actual clicked target AND the event object
        selectBlock(block, e.target, e);
    });
    // Add controls to any images in this block
    enhanceImageControls(block);
}

function selectBlock(block, targetElement = null, event = null) {
    // If called without explicit event, try to grab window.event as fallback, though explicitly passing is better
    const e = event || window.event;
    const isShift = e && e.shiftKey;

    // --- Multi-Select Logic ---
    if (isShift) {
        // Case A: Inner Element Multi-Select
        if (targetElement && targetElement !== block && !targetElement.classList.contains('builder-block')) {
            // Ensure the EXISTING activeElement is included in the set before we switch focus
            if (activeElement && activeElement !== targetElement && !selectedElements.has(activeElement)) {
                selectedElements.add(activeElement);
                // Ensure visual state is kept
                activeElement.classList.add('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2');
            }

            if (selectedElements.has(targetElement)) {
                selectedElements.delete(targetElement);
                targetElement.classList.remove('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2');
            } else {
                selectedElements.add(targetElement);
                targetElement.classList.add('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2');
            }

            activeElement = targetElement; // Update primary focus to latest clicked
            activeBlock = block;
            return;
        }

        // Case B: Block Multi-Select (if clicking the block itself or if target isn't an inner element)
        if (selectedBlocks.has(block)) {
            selectedBlocks.delete(block);
            block.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2');
        } else {
            selectedBlocks.add(block);
            block.classList.add('ring-2', 'ring-blue-500', 'ring-offset-2');
        }
        activeBlock = block;
        return;
    }

    // --- Standard Single Select Logic ---

    // Clear Multi-Select States
    selectedBlocks.forEach(b => b.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2'));
    selectedBlocks.clear();

    selectedElements.forEach(el => el.classList.remove('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2'));
    selectedElements.clear();

    // Clear previous single selection outlines
    if (activeBlock && activeBlock !== block) activeBlock.classList.remove('is-selected');
    if (activeElement) activeElement.classList.remove('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2');

    activeBlock = block;
    activeBlock.classList.add('is-selected');

    // If targetElement is provided and is not the block itself, select it (Granular Selection)
    if (targetElement && targetElement !== block && !targetElement.classList.contains('builder-block')) {
        activeElement = targetElement;
        // Add visual indicator
        activeElement.classList.add('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2');
    } else {
        activeElement = null;
    }

    updateSidebar();
}

function deselectAll(e) {
    // If clicking sidebar or modals, don't deselect
    if (e.target.closest('#pro-sidebar') || e.target.closest('.image-control-btn') || e.target.closest('#delete-modal') || e.target.closest('#templates-modal') || e.target.closest('#magic-modal')) return;

    // Clear block selection
    if (activeBlock) {
        activeBlock.classList.remove('is-selected');
        activeBlock = null;
    }

    // Clear multi-selection
    selectedBlocks.forEach(b => b.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2'));
    selectedBlocks.clear();

    selectedElements.forEach(el => el.classList.remove('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2'));
    selectedElements.clear();

    // Clear element selection
    if (activeElement) {
        activeElement.classList.remove('element-selected', 'outline-dashed', 'outline-2', 'outline-blue-500', 'outline-offset-2');
        activeElement = null;
    }

    updateSidebar();
}

function setWidth(w) {
    if (!activeBlock) return;
    // Remove mobile-first responsive classes to force layout
    activeBlock.classList.remove('w-1/4', 'w-1/3', 'w-1/2', 'w-2/3', 'w-full', 'md:w-1/4', 'md:w-1/3', 'md:w-1/2', 'md:w-2/3');

    if (w === 100) activeBlock.classList.add('w-full');
    if (w === 25) activeBlock.classList.add('w-1/4');
    if (w === 33) activeBlock.classList.add('w-1/3');
    if (w === 50) activeBlock.classList.add('w-1/2');
    if (w === 66) activeBlock.classList.add('w-2/3');
}

function setImageSize(size) {
    if (!activeBlock) return;
    const img = activeBlock.querySelector('img');
    if (!img) return;
    const container = img.closest('div');
    if (!container) return;
    // Remove fixed pixel widths and use relative sizing
    container.classList.remove('max-w-[200px]', 'max-w-[280px]', 'max-w-[400px]', 'max-w-full', 'w-1/4', 'w-1/3', 'w-1/2', 'w-2/3', 'w-full');
    if (size === 'sm') container.classList.add('w-1/4');
    if (size === 'md') container.classList.add('w-1/3');
    if (size === 'lg') container.classList.add('w-1/2');
    if (size === 'xl') container.classList.add('w-full');
    // Ensure image scales
    img.classList.add('w-full', 'h-auto');
}

function setCardAspectRatio() {
    const cardContainer = document.getElementById('card-container');
    if (!cardContainer) return;

    // Set the card container to 16:9 aspect ratio
    cardContainer.style.aspectRatio = '16 / 9';
    cardContainer.style.width = '100%';
    cardContainer.style.maxWidth = '1600px'; // Max reasonable size

    // Ensure card fills container
    const card = document.getElementById('product-card');
    if (card) {
        card.style.height = '100%';
    }
}
function setPadding(p) {
    if (!activeBlock) return;
    activeBlock.classList.remove('p-4', 'p-8', 'p-12', 'px-8', 'py-6');
    p.split(' ').forEach(c => activeBlock.classList.add(c));
}
// --- Delete Logic with Custom Modal ---
let _deleteTarget = 'block'; // 'block' | 'element' | 'multi' | 'multi-element'

function toggleDeleteModal(show) {
    const modal = document.getElementById('delete-modal');
    if (!modal) return;

    if (show) {
        modal.classList.remove('hidden');
        // Update text context
        const msg = document.getElementById('delete-msg');
        if (msg) {
            if (selectedBlocks.size > 0 && selectedElements.size === 0) {
                msg.innerText = `Are you sure you want to delete ${selectedBlocks.size} selected blocks?`;
                _deleteTarget = 'multi';
            } else if (selectedElements.size > 0) {
                const count = selectedElements.size + (activeElement && !selectedElements.has(activeElement) ? 1 : 0);
                // Normalize: ensure activeElement is in the set if it's the target
                if (activeElement) selectedElements.add(activeElement);

                msg.innerText = `Are you sure you want to delete ${selectedElements.size} selected components?`;
                _deleteTarget = 'multi-element';
            } else if (activeElement && activeElement !== activeBlock && !activeElement.classList.contains('builder-block')) {
                msg.innerText = "Are you sure you want to delete this specific element? The surrounding block will remain.";
                _deleteTarget = 'element';
            } else {
                msg.innerText = "Are you sure you want to delete this entire block?";
                _deleteTarget = 'block';
            }
        }
    } else {
        modal.classList.add('hidden');
    }
}

function deleteBlock() {
    if (!activeBlock && selectedBlocks.size === 0 && selectedElements.size === 0 && !activeElement) return;
    toggleDeleteModal(true);
}

function confirmDelete() {
    saveHistory(); // Auto-save before delete

    if (_deleteTarget === 'multi') {
        selectedBlocks.forEach(blk => blk.remove());
        selectedBlocks.clear();
        activeBlock = null;
        activeElement = null;
    }
    else if (_deleteTarget === 'multi-element') {
        selectedElements.forEach(el => el.remove());
        selectedElements.clear();
        activeElement = null;
        // Keep activeBlock selected
        if (activeBlock) selectBlock(activeBlock);
    }
    else if (_deleteTarget === 'element' && activeElement) {
        // Granular Delete: Remove only the sub-element
        activeElement.remove();
        activeElement = null;
        // Keep activeBlock selected
        if (activeBlock) selectBlock(activeBlock);
    }
    else if (activeBlock) {
        // Block Delete
        activeBlock.remove();
        activeBlock = null;
        activeElement = null;
    }

    updateSidebar();
    toggleDeleteModal(false);
}

// --- Image Studio Helper Functions ---

function getTargetImgContainer() {
    if (!activeElement) return null;

    // Check if activeElement itself is an image container
    // Use className.includes() because classList.contains() doesn't work with slashes
    if (activeElement.className && activeElement.className.includes('group/img')) {
        return activeElement;
    }

    // Check if it's an IMG tag - return its parent container
    if (activeElement.tagName === 'IMG') {
        const parent = activeElement.parentElement;
        if (parent && (parent.className.includes('group/img') || parent.querySelector('input[type="file"]'))) {
            return parent;
        }
        return parent; // Return parent anyway for images
    }

    // Check if we're inside an image container
    let current = activeElement.parentElement;
    while (current && current !== document.body) {
        if (current.className && current.className.includes('group/img')) {
            return current;
        }
        // Also check for containers with file inputs (common pattern for image upload areas)
        if (current.querySelector && current.querySelector('input[type="file"][accept*="image"]') && current.querySelector('img')) {
            return current;
        }
        current = current.parentElement;
    }

    return null;
}

function setImgBackdrop(type) {
    const el = getTargetImgContainer();
    if (!el) return;

    // CRITICAL: Find and clear any internal background layers that would occlude our backdrop
    const children = el.children;
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.tagName === 'IMG' || child.tagName === 'INPUT' ||
            child.classList.contains('texture-layer') ||
            child.hasAttribute('contenteditable')) continue;

        const isAbsoluteInset = child.className && typeof child.className === 'string' &&
            (child.className.includes('absolute') && child.className.includes('inset-0'));

        if (isAbsoluteInset) {
            const hasBg = child.className.match(/\b(bg-gradient|bg-[a-z]|from-|to-)/);
            const hasInlineGradient = child.style.backgroundImage || child.style.backgroundColor;

            if (hasBg || hasInlineGradient) {
                child.style.backgroundImage = 'none';
                child.style.backgroundColor = 'transparent';
                child.className = child.className.replace(/\b(bg-gradient-\S+|from-\S+|to-\S+|via-\S+|bg-white|bg-black|bg-zinc-\S+|bg-slate-\S+|bg-neutral-\S+|bg-vial-\S+|bg-blue-\S+|bg-indigo-\S+|bg-purple-\S+|bg-emerald-\S+|bg-cyan-\S+|bg-rose-\S+|bg-orange-\S+|bg-pink-\S+|bg-red-\S+|bg-amber-\S+|bg-sky-\S+|bg-fuchsia-\S+)\b/g, '');
            }
        }
    }

    // Reset Base Backgrounds on the container itself
    el.classList.remove('bg-white', 'bg-black', 'bg-zinc-900', 'bg-slate-50', 'bg-neutral-800', 'bg-[#050505]', 'bg-zinc-950',
        'bg-zinc-800', 'bg-slate-700', 'bg-neutral-600', 'bg-blue-600', 'bg-emerald-600', 'bg-red-600', 'bg-purple-600',
        'bg-orange-500', 'bg-pink-500');
    el.style.backgroundImage = '';
    el.style.backgroundColor = '';
    el.style.boxShadow = '';
    el.classList.remove('border', 'border-vial-accent/20', 'bg-vial-accent', 'bg-white', 'bg-black', 'bg-zinc-950', 'bg-neutral-900', 'bg-slate-900');
    // Aggressive cleanup of ANY bg- class to prevent conflicts with !important utilities
    const classes = Array.from(el.classList);
    classes.forEach(c => {
        if (c.startsWith('bg-') || c.startsWith('from-') || c.startsWith('to-') || c.startsWith('via-')) {
            el.classList.remove(c);
        }
    });

    // Ensure stacking context
    el.style.position = 'relative';
    el.style.overflow = 'hidden'; // clip rounded corners
    const img = el.querySelector('img');
    if (img) {
        img.style.position = 'relative';
        img.style.zIndex = '20';
    }

    // ========== PRESETS ==========
    if (type === 'soft') {
        el.classList.add('bg-gradient-to-br', 'from-neutral-800', 'to-neutral-900');
    } else if (type === 'glow') {
        el.classList.add('bg-gradient-to-tr', 'from-neutral-900', 'to-vial-accent/30');
    } else if (type === 'mesh') {
        el.style.backgroundImage = 'radial-gradient(at 0% 0%, hsla(253,16%,7%,1) 0, transparent 50%), radial-gradient(at 50% 0%, hsla(225,39%,30%,1) 0, transparent 50%), radial-gradient(at 100% 0%, hsla(339,49%,30%,1) 0, transparent 50%)';
        el.style.backgroundColor = '#18181b';
    } else if (type === 'split') {
        el.style.backgroundImage = 'linear-gradient(to bottom, #262626 50%, #171717 50%)';
    } else if (type === 'neon') {
        el.classList.add('bg-vial-accent/5', 'border', 'border-vial-accent/20');
        el.style.boxShadow = '0 0 30px var(--accent-transparent)';
    } else if (type === 'clean') {
        el.classList.add('bg-white', 'text-slate-900');
    } else if (type === 'deep') {
        el.style.backgroundImage = 'linear-gradient(to bottom, #18181b, #000000)';
    } else if (type === 'spotlight') {
        el.style.backgroundImage = 'radial-gradient(ellipse at center, #404040 0%, #171717 70%)';
    } else if (type === 'aurora') {
        el.style.backgroundImage = 'linear-gradient(135deg, rgba(16,185,129,0.3) 0%, rgba(6,182,212,0.2) 50%, rgba(59,130,246,0.3) 100%)';
        el.style.backgroundColor = '#0f172a';
    }
    // ========== GRADIENTS ==========
    else if (type === 'grad-blue') {
        el.style.backgroundImage = 'linear-gradient(135deg, #2563eb 0%, #312e81 100%)';
    } else if (type === 'grad-purple') {
        el.style.backgroundImage = 'linear-gradient(135deg, #9333ea 0%, #831843 100%)';
    } else if (type === 'grad-green') {
        el.style.backgroundImage = 'linear-gradient(135deg, #059669 0%, #115e59 100%)';
    } else if (type === 'grad-orange') {
        el.style.backgroundImage = 'linear-gradient(135deg, #f97316 0%, #991b1b 100%)';
    } else if (type === 'grad-rose') {
        el.style.backgroundImage = 'linear-gradient(135deg, #fb7185 0%, #9d174d 100%)';
    } else if (type === 'grad-sky') {
        el.style.backgroundImage = 'linear-gradient(135deg, #38bdf8 0%, #1d4ed8 100%)';
    } else if (type === 'grad-amber') {
        el.style.backgroundImage = 'linear-gradient(135deg, #fbbf24 0%, #c2410c 100%)';
    } else if (type === 'grad-slate') {
        el.style.backgroundImage = 'linear-gradient(135deg, #475569 0%, #0f172a 100%)';
    } else if (type === 'grad-cyber') {
        el.style.backgroundImage = 'linear-gradient(135deg, #06b6d4 0%, #7c3aed 100%)';
    } else if (type === 'grad-midnight') {
        el.style.backgroundImage = 'linear-gradient(135deg, #312e81 0%, #000000 100%)';
    } else if (type === 'grad-peach') {
        el.style.backgroundImage = 'linear-gradient(135deg, #fda4af 0%, #fb923c 100%)';
    } else if (type === 'grad-neon') {
        el.style.backgroundImage = 'linear-gradient(135deg, #d946ef 0%, #7c3aed 50%, #06b6d4 100%)';
    }
    // ========== SOLID COLORS ==========
    else if (type === 'solid-white') {
        el.style.backgroundColor = '#ffffff';
        el.classList.add('text-slate-900');
    } else if (type === 'solid-black') {
        el.style.backgroundColor = '#000000';
    } else if (type === 'solid-zinc') {
        el.style.backgroundColor = '#27272a';
    } else if (type === 'solid-slate') {
        el.style.backgroundColor = '#334155';
    } else if (type === 'solid-neutral') {
        el.style.backgroundColor = '#525252';
    } else if (type === 'solid-accent') {
        el.style.backgroundColor = 'var(--accent)';
    } else if (type === 'solid-blue') {
        el.style.backgroundColor = '#2563eb';
    } else if (type === 'solid-green') {
        el.style.backgroundColor = '#059669';
    } else if (type === 'solid-red') {
        el.style.backgroundColor = '#dc2626';
    } else if (type === 'solid-purple') {
        el.style.backgroundColor = '#9333ea';
    } else if (type === 'solid-orange') {
        el.style.backgroundColor = '#f97316';
    } else if (type === 'solid-pink') {
        el.style.backgroundColor = '#ec4899';
    }

    saveHistory();
}

// Toggle backdrop category panels
function toggleBackdropCategory(category) {
    const panels = ['presets', 'gradients', 'solid', 'custom'];
    panels.forEach(p => {
        const panel = document.getElementById('backdrop-' + p);
        if (panel) {
            if (p === category) {
                panel.classList.remove('hidden');
            } else {
                panel.classList.add('hidden');
            }
        }
    });
}

// Apply custom backdrop from color pickers
function applyCustomBackdrop(mode) {
    const el = getTargetImgContainer();
    if (!el) return;

    // Clear internal bg layers first
    const children = el.children;
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.tagName === 'IMG' || child.tagName === 'INPUT' ||
            child.classList.contains('texture-layer') ||
            child.hasAttribute('contenteditable')) continue;
        const isAbsoluteInset = child.className && typeof child.className === 'string' &&
            (child.className.includes('absolute') && child.className.includes('inset-0'));
        if (isAbsoluteInset) {
            child.style.backgroundImage = 'none';
            child.style.backgroundColor = 'transparent';
        }
    }

    // Clear existing styles
    el.style.backgroundImage = '';
    el.style.backgroundColor = '';
    el.className = el.className.replace(/\b(bg-gradient-\S+|from-\S+|to-\S+|via-\S+)\b/g, '');

    if (mode === 'solid') {
        const color = document.getElementById('custom-backdrop-color')?.value || '#1a1a2e';
        el.style.backgroundColor = color;
        // Update preview
        const preview = document.getElementById('custom-color-preview');
        if (preview) preview.style.background = color;
        const hex = document.getElementById('custom-backdrop-hex');
        if (hex) hex.value = color;
    } else if (mode === 'gradient') {
        const from = document.getElementById('custom-grad-from')?.value || '#3b82f6';
        const to = document.getElementById('custom-grad-to')?.value || '#6366f1';
        const dir = document.getElementById('custom-grad-dir')?.value || 'to-br';

        const dirMap = {
            'to-br': '135deg',
            'to-r': '90deg',
            'to-b': '180deg',
            'to-tr': '45deg',
            'to-t': '0deg'
        };
        el.style.backgroundImage = `linear-gradient(${dirMap[dir]}, ${from} 0%, ${to} 100%)`;
    }

    saveHistory();
}

// For live preview of custom solid color
function setImgBackdropCustom(mode, color) {
    const preview = document.getElementById('custom-color-preview');
    if (preview && mode === 'solid') {
        preview.style.background = color;
        const hex = document.getElementById('custom-backdrop-hex');
        if (hex) hex.value = color;
    }
}

function setImgTexture(type) {
    const el = getTargetImgContainer();
    if (!el) return;

    let texture = el.querySelector('.texture-layer');
    if (!texture) {
        texture = document.createElement('div');
        texture.className = 'texture-layer absolute inset-0 pointer-events-none z-10';
        el.appendChild(texture);
    }

    // Get current opacity from slider or use default
    const opacitySlider = document.getElementById('texture-opacity');
    const opacity = opacitySlider ? (parseInt(opacitySlider.value) / 100) : 0.3;

    texture.style.backgroundImage = '';
    texture.style.backgroundSize = '';
    texture.style.opacity = opacity;

    if (type === 'none') {
        texture.remove();
        saveHistory();
        return;
    }

    if (type === 'grid') {
        texture.style.backgroundImage = 'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)';
        texture.style.backgroundSize = '20px 20px';
    } else if (type === 'dots') {
        texture.style.backgroundImage = 'radial-gradient(rgba(255,255,255,0.4) 1px, transparent 1px)';
        texture.style.backgroundSize = '10px 10px';
    } else if (type === 'noise') {
        texture.style.backgroundImage = `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)' opacity='0.5'/%3E%3C/svg%3E")`;
    } else if (type === 'scanlines') {
        texture.style.backgroundImage = 'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(255,255,255,0.15) 2px, rgba(255,255,255,0.15) 4px)';
    } else if (type === 'diagonal') {
        texture.style.backgroundImage = 'repeating-linear-gradient(45deg, transparent, transparent 5px, rgba(255,255,255,0.1) 5px, rgba(255,255,255,0.1) 10px)';
    } else if (type === 'halftone') {
        texture.style.backgroundImage = 'radial-gradient(rgba(255,255,255,0.3) 2px, transparent 2px)';
        texture.style.backgroundSize = '8px 8px';
    } else if (type === 'radial') {
        texture.style.backgroundImage = 'repeating-radial-gradient(circle at center, transparent 0, transparent 10px, rgba(255,255,255,0.1) 10px, rgba(255,255,255,0.1) 20px)';
    } else if (type === 'cross') {
        texture.style.backgroundImage = 'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(45deg, transparent 49%, rgba(255,255,255,0.05) 49%, rgba(255,255,255,0.05) 51%, transparent 51%)';
        texture.style.backgroundSize = '20px 20px, 20px 20px, 28px 28px';
    }

    saveHistory();
}

// Set texture opacity
function setTextureOpacity(value) {
    const el = getTargetImgContainer();
    if (!el) return;

    const texture = el.querySelector('.texture-layer');
    if (texture) {
        texture.style.opacity = value / 100;
    }

    // Update display
    const display = document.getElementById('texture-opacity-val');
    if (display) display.textContent = value + '%';

    saveHistory();
}

// Set shape for BACKDROP/CONTAINER only (does not affect image)
function setBackdropShape(cls) {
    const el = getTargetImgContainer();
    if (!el) return;

    // Remove all shape classes from container
    el.classList.remove('rounded-none', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full', 'rounded-[3rem]', 'rounded-[4rem]');

    if (cls && cls !== 'default') {
        el.classList.add(cls);
        // Add overflow hidden to ensure content respects the shape
        el.classList.add('overflow-hidden');
    }

    saveHistory();
}

// Set shape for IMAGE only (does not affect backdrop/container)
function setImageOnlyShape(cls) {
    const el = getTargetImgContainer();
    if (!el) return;

    const img = el.querySelector('img');
    if (!img) return;

    // Remove all shape classes from image
    img.classList.remove('rounded-none', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full', 'rounded-[3rem]', 'rounded-[4rem]');

    if (cls && cls !== 'default') {
        img.classList.add(cls);
    }

    saveHistory();
}

// Legacy function - applies shape to both (kept for backwards compatibility)
function setImgShape(cls) {
    const el = getTargetImgContainer();
    if (!el) return;
    // Remove all shape classes
    el.classList.remove('rounded-none', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full', 'rounded-[3rem]', 'rounded-[4rem]');
    if (cls && cls !== 'default') el.classList.add(cls);
    saveHistory();
}

// Set effect for IMAGE only (does not affect backdrop/container)
function setImageEffect(eff) {
    const el = getTargetImgContainer();
    if (!el) return;

    const img = el.querySelector('img');
    if (!img) return;

    // Reset image-specific effects
    img.style.animation = '';
    img.style.webkitBoxReflect = '';
    img.style.filter = img.style.filter?.replace(/drop-shadow\([^)]+\)/g, '').trim() || '';
    img.classList.remove('animate-float');

    if (eff === 'float') {
        img.style.animation = 'float 6s ease-in-out infinite';
    } else if (eff === 'reflection') {
        img.style.webkitBoxReflect = 'below 0px linear-gradient(to bottom, rgba(0,0,0,0.0), rgba(0,0,0,0.4))';
    } else if (eff === 'glow') {
        img.style.filter = (img.style.filter || '') + ' drop-shadow(0 0 20px rgba(255,255,255,0.5))';
    } else if (eff === 'desaturate') {
        img.style.filter = 'saturate(50%)';
    }
    // 'none' just clears all effects (already done above)

    saveHistory();
}

function setImgEffect(eff) {
    const el = getTargetImgContainer();
    if (!el) return;

    // Remove all effect classes first
    el.classList.remove('shadow-[inset_0_0_50px_rgba(255,255,255,0.2)]', 'shadow-[inset_0_0_50px_rgba(0,0,0,0.5)]', 'animate-pulse');
    el.style.boxShadow = el.style.boxShadow?.replace(/inset [^,]+,?/g, '').replace(/^,\s*/, '') || '';

    const img = el.querySelector('img');
    if (img) {
        img.classList.remove('animate-float', 'active-reflection');
        img.style.animation = '';
        img.style.webkitBoxReflect = '';
    }

    // Remove vignette layer if exists
    const vignette = el.querySelector('.vignette-layer');
    if (vignette) vignette.remove();

    if (eff === 'inner-glow') {
        el.classList.add('shadow-[inset_0_0_50px_rgba(255,255,255,0.2)]');
    } else if (eff === 'inner-shadow') {
        el.classList.add('shadow-[inset_0_0_50px_rgba(0,0,0,0.5)]');
    } else if (eff === 'float') {
        if (img) img.style.animation = 'float 6s ease-in-out infinite';
    } else if (eff === 'pulse') {
        el.style.animation = 'pulse-glow 2s ease-in-out infinite';
    } else if (eff === 'reflection') {
        if (img) img.style.webkitBoxReflect = 'below 0px linear-gradient(to bottom, rgba(0,0,0,0.0), rgba(0,0,0,0.4))';
    } else if (eff === 'vignette') {
        const vig = document.createElement('div');
        vig.className = 'vignette-layer absolute inset-0 pointer-events-none z-20';
        vig.style.boxShadow = 'inset 0 0 100px 50px rgba(0,0,0,0.6)';
        el.appendChild(vig);
    } else if (eff === 'none') {
        el.style.animation = '';
    }
    saveHistory();
}

// ==================== IMAGE STUDIO TAB FUNCTIONS ====================

// Switch between Backdrop and Image tabs
function switchStudioTab(tab) {
    const backdropTab = document.getElementById('studio-tab-backdrop');
    const imageTab = document.getElementById('studio-tab-image');
    const backdropControls = document.getElementById('studio-backdrop-controls');
    const imageControls = document.getElementById('studio-image-controls');

    if (tab === 'backdrop') {
        backdropTab.classList.add('bg-vial-accent', 'text-white');
        backdropTab.classList.remove('text-neutral-400');
        imageTab.classList.remove('bg-vial-accent', 'text-white');
        imageTab.classList.add('text-neutral-400');
        backdropControls.classList.remove('hidden');
        imageControls.classList.add('hidden');
    } else {
        imageTab.classList.add('bg-vial-accent', 'text-white');
        imageTab.classList.remove('text-neutral-400');
        backdropTab.classList.remove('bg-vial-accent', 'text-white');
        backdropTab.classList.add('text-neutral-400');
        imageControls.classList.remove('hidden');
        backdropControls.classList.add('hidden');

        // Update image status
        updateImageStatus();
    }
}

// Update custom color preview
function updateCustomColorPreview(color) {
    const preview = document.getElementById('custom-color-preview');
    if (preview) preview.style.background = color;
    const hex = document.getElementById('custom-backdrop-hex');
    if (hex) hex.value = color;
}

// Trigger vial image file input
function triggerVialImageUpload() {
    const input = document.getElementById('vial-image-input');
    if (input) input.click();
}

// Handle vial image upload
function handleVialImageUpload(input) {
    if (!input.files || !input.files[0]) return;

    const file = input.files[0];
    const reader = new FileReader();

    reader.onload = function (e) {
        const el = getTargetImgContainer();
        if (!el) return;

        // Find or create the image
        let img = el.querySelector('img');
        if (!img) {
            img = document.createElement('img');
            img.className = 'w-full h-auto object-contain drop-shadow-2xl transition-all duration-300 relative z-20';
            el.appendChild(img);
        }

        img.src = e.target.result;
        updateImageStatus();
        saveHistory();
    };

    reader.readAsDataURL(file);
}

// Update the image status label
function updateImageStatus() {
    const el = getTargetImgContainer();
    const label = document.getElementById('image-status-label');
    const removeBtn = document.getElementById('btn-remove-image');

    if (!el || !label) return;

    const img = el.querySelector('img');
    if (img && img.src && !img.src.includes('placehold') && !img.src.includes('data:,')) {
        label.textContent = 'Image uploaded';
        label.classList.remove('text-neutral-400');
        label.classList.add('text-emerald-400');
        if (removeBtn) removeBtn.classList.remove('hidden');
    } else {
        label.textContent = 'No image uploaded';
        label.classList.add('text-neutral-400');
        label.classList.remove('text-emerald-400');
        if (removeBtn) removeBtn.classList.add('hidden');
    }
}

// Remove the vial image
function removeVialImage() {
    const el = getTargetImgContainer();
    if (!el) return;

    const img = el.querySelector('img');
    if (img) {
        img.src = '';
        img.style.display = 'none';
    }

    updateImageStatus();
    saveHistory();
}

// Set image filter
function setImageFilter(filter) {
    const el = getTargetImgContainer();
    if (!el) return;

    const img = el.querySelector('img');
    if (!img) return;

    img.style.filter = '';

    if (filter === 'grayscale') {
        img.style.filter = 'grayscale(100%)';
    } else if (filter === 'sepia') {
        img.style.filter = 'sepia(80%)';
    } else if (filter === 'saturate') {
        img.style.filter = 'saturate(150%)';
    } else if (filter === 'contrast') {
        img.style.filter = 'contrast(130%)';
    } else if (filter === 'brightness') {
        img.style.filter = 'brightness(120%)';
    }

    saveHistory();
}

// Set image size
function setImageSize(value) {
    const el = getTargetImgContainer();
    if (!el) return;

    const img = el.querySelector('img');
    if (!img) return;

    img.style.transform = `scale(${value / 100})`;

    const display = document.getElementById('image-size-val');
    if (display) display.textContent = value + '%';

    saveHistory();
}

// Set image position/alignment
function setImagePosition(pos) {
    const el = getTargetImgContainer();
    if (!el) return;

    el.classList.remove('items-start', 'items-center', 'items-end');

    if (pos === 'start') {
        el.classList.add('items-start');
    } else if (pos === 'center') {
        el.classList.add('items-center');
    } else if (pos === 'end') {
        el.classList.add('items-end');
    }

    saveHistory();
}

// Set image drop shadow
function setImageShadow(size) {
    const el = getTargetImgContainer();
    if (!el) return;

    const img = el.querySelector('img');
    if (!img) return;

    img.classList.remove('drop-shadow-sm', 'drop-shadow', 'drop-shadow-lg', 'drop-shadow-xl', 'drop-shadow-2xl');

    if (size === 'sm') {
        img.classList.add('drop-shadow-lg');
    } else if (size === 'lg') {
        img.classList.add('drop-shadow-xl');
    } else if (size === '2xl') {
        img.classList.add('drop-shadow-2xl');
    }
    // 'none' just removes all shadow classes

    saveHistory();
}

function addBlock(type) {
    const div = document.createElement('div');
    div.className = 'builder-block w-full p-8 border border-transparent hover:border-white/10 relative';
    let html = '';
    if (type === 'text') {
        html = `<h2 class="text-2xl font-bold mb-2" contenteditable="true">New Title</h2><p class="opacity-70" contenteditable="true">Description text.</p>`;
    } else if (type === 'image') {
        div.classList.add('md:w-1/2', 'flex', 'justify-center');
        // Removed onclick, added relative/group classes for enhancer
        html = `<div class="w-full relative group/img cursor-pointer"><img src="https://placehold.co/600x400/222/555?text=Image" class="w-full rounded shadow-2xl"><input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)"></div>`;
    } else if (type === 'list') {
        html = `<ul class="space-y-2"><li class="flex gap-3"><span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-vial-accent"></span><span class="opacity-70" contenteditable="true">Item</span></li></ul>`;
    } else if (type === 'divider') {
        div.className = 'builder-block w-full px-8 py-4';
        html = `<div class="h-px bg-white/10 w-full"></div>`;
    } else if (type === 'callout') {
        div.className = 'builder-block w-full p-6 border-l-4 border-vial-accent bg-white/5 relative glass-effect';
        html = `<div class="flex gap-4 items-start">
                    <i class="fa-solid fa-circle-info text-vial-accent text-xl mt-1"></i>
                    <div>
                        <h4 class="font-bold text-base mb-1" contenteditable="true">Important Note</h4>
                        <p class="text-xs opacity-80 leading-relaxed" contenteditable="true">This product is for laboratory research use only.</p>
                    </div>
                </div>`;
    } else if (type === 'grid-2') {
        div.className = 'builder-block w-full p-8 grid grid-cols-2 gap-8 relative';
        html = `<div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Col 1</h4><p class="text-xs opacity-70" contenteditable="true">Content here.</p></div><div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Col 2</h4><p class="text-xs opacity-70" contenteditable="true">Content here.</p></div>`;
    } else if (type === 'grid-1-2') {
        div.className = 'builder-block w-full p-8 grid grid-cols-3 gap-8 relative';
        html = `<div class="col-span-1 p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Side</h4><p class="text-xs opacity-70" contenteditable="true">Info.</p></div><div class="col-span-2 p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Main Canvas</h4><p class="text-xs opacity-70" contenteditable="true">Primary content area.</p></div>`;
    } else if (type === 'grid-2-1') {
        div.className = 'builder-block w-full p-8 grid grid-cols-3 gap-8 relative';
        html = `<div class="col-span-2 p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Main Canvas</h4><p class="text-xs opacity-70" contenteditable="true">Primary content.</p></div><div class="col-span-1 p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Side</h4><p class="text-xs opacity-70" contenteditable="true">Info.</p></div>`;
    } else if (type === 'grid-3') {
        div.className = 'builder-block w-full p-8 grid grid-cols-3 gap-4 relative';
        html = `<div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">1</h4></div><div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">2</h4></div><div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">3</h4></div>`;
    } else if (type === 'sidebar') {
        div.className = 'builder-block w-full flex relative';
        div.style.padding = '0';
        html = `<div class="w-1/3 bg-vial-accent/20 p-8 flex flex-col justify-center border-r border-white/5"><h1 class="text-4xl font-black mb-4" contenteditable="true">SIDE<br>BAR</h1><div class="w-12 h-1 bg-current mb-4"></div><p class="opacity-70 text-xs" contenteditable="true">Vertical layout accent.</p></div><div class="w-2/3 p-8 flex flex-col justify-center"><h2 class="text-2xl font-bold mb-2" contenteditable="true">Content Area</h2><p class="opacity-60" contenteditable="true">Detailed product specifications.</p></div>`;

    } else if (type === 'stats') {
        div.className = 'builder-block w-full p-8 border-t border-b border-white/5 relative';
        html = `<div class="grid grid-cols-3 divide-x divide-white/10 text-center">
                    <div class="px-4">
                        <div class="text-3xl font-bold mb-1 text-vial-accent" contenteditable="true">99%</div>
                        <div class="text-[10px] opacity-50 uppercase tracking-widest font-mono" contenteditable="true">Purity</div>
                    </div>
                    <div class="px-4">
                        <div class="text-3xl font-bold mb-1 text-vial-accent" contenteditable="true">5mg</div>
                        <div class="text-[10px] opacity-50 uppercase tracking-widest font-mono" contenteditable="true">Volume</div>
                    </div>
                    <div class="px-4">
                        <div class="text-3xl font-bold mb-1 text-vial-accent" contenteditable="true">USA</div>
                        <div class="text-[10px] opacity-50 uppercase tracking-widest font-mono" contenteditable="true">Origin</div>
                    </div>
                </div>`;
    } else if (type === 'features') {
        div.className = 'builder-block w-full p-8 flex gap-8 items-center relative';
        html = `<div class="w-1/2">
                    <h3 class="text-xl font-bold mb-4" contenteditable="true">Key Features</h3>
                    <ul class="space-y-4">
                        <li class="flex items-center gap-3">
                            <i class="fa-solid fa-check text-vial-accent bg-vial-accent/10 p-2 rounded-full text-xs"></i>
                            <span class="opacity-80 text-sm" contenteditable="true">HPLC Tested >99% Purity</span>
                        </li>
                        <li class="flex items-center gap-3">
                            <i class="fa-solid fa-flask text-vial-accent bg-vial-accent/10 p-2 rounded-full text-xs"></i>
                            <span class="opacity-80 text-sm" contenteditable="true">Sterile Vacuum Sealed Vial</span>
                        </li>
                        <li class="flex items-center gap-3">
                            <i class="fa-solid fa-shield text-vial-accent bg-vial-accent/10 p-2 rounded-full text-xs"></i>
                            <span class="opacity-80 text-sm" contenteditable="true">Third-Party Verified</span>
                        </li>
                    </ul>
                </div>
                <div class="w-1/2 h-48 bg-white/5 rounded-xl border border-white/10 flex items-center justify-center relative group/img cursor-pointer transition hover:bg-white/10">
                    <i class="fa-regular fa-image text-3xl opacity-20"></i>
                    <img src="" class="absolute inset-0 w-full h-full object-contain opacity-0 group-hover:opacity-100 transition">
                    <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                </div>`;
    } else if (type === 'specs') {
        div.className = 'builder-block w-full px-8 py-4 relative';
        html = `<div class="grid grid-cols-4 gap-4 p-4 bg-white/5 rounded border border-white/10">
                    <div class="text-center border-r border-white/10 last:border-0">
                        <div class="text-[9px] opacity-40 uppercase mb-1" contenteditable="true">Form</div>
                        <div class="font-mono text-xs font-bold" contenteditable="true">Lyophilized</div>
                    </div>
                    <div class="text-center border-r border-white/10 last:border-0">
                        <div class="text-[9px] opacity-40 uppercase mb-1" contenteditable="true">CAS No.</div>
                        <div class="font-mono text-xs font-bold" contenteditable="true">123-45-6</div>
                    </div>
                    <div class="text-center border-r border-white/10 last:border-0">
                        <div class="text-[9px] opacity-40 uppercase mb-1" contenteditable="true">Mass</div>
                        <div class="font-mono text-xs font-bold" contenteditable="true">3200 Da</div>
                    </div>
                    <div class="text-center">
                        <div class="text-[9px] opacity-40 uppercase mb-1" contenteditable="true">Storage</div>
                        <div class="font-mono text-xs font-bold" contenteditable="true">-20Â°C</div>
                    </div>
                </div>`;
    } else if (type === 'badge') {
        div.classList.add('w-auto', 'absolute', 'z-20');
        div.style.left = '50px';
        div.style.top = '50px';
        html = `<div class="px-3 py-1 bg-vial-accent text-white text-[10px] font-bold uppercase tracking-wider rounded-full shadow-lg border border-white/20 flex items-center justify-center leading-none" contenteditable="true">NEW ARRIVAL</div>`;
    }
    div.innerHTML = html;
    document.getElementById('product-card').appendChild(div);
    attachListeners(div);
    initDrag(div);
    div.scrollIntoView({ behavior: 'smooth' });
}


function toggleGlass() {
    if (!activeBlock) return;
    activeBlock.classList.toggle('glass-effect');
    /* Add visual styles for Glassmorphism explicitly if Tailwind classes aren't enough */
    if (activeBlock.classList.contains('glass-effect')) {
        activeBlock.classList.add('backdrop-blur-md', 'bg-white/10', 'border-white/20');
        activeBlock.classList.remove('bg-neutral-900', 'bg-black');
    } else {
        activeBlock.classList.remove('backdrop-blur-md', 'bg-white/10', 'border-white/20');
    }
    updateSidebar();
}

function toggleShadow() {
    if (!activeBlock) return;
    // Toggle between shadow classes
    if (activeBlock.classList.contains('shadow-2xl')) {
        activeBlock.classList.remove('shadow-2xl');
        activeBlock.classList.add('shadow-none');
    } else if (activeBlock.classList.contains('shadow-none')) {
        activeBlock.classList.remove('shadow-none');
        activeBlock.classList.add('shadow-lg');
    } else if (activeBlock.classList.contains('shadow-lg')) {
        activeBlock.classList.remove('shadow-lg');
        activeBlock.classList.add('shadow-2xl');
    } else {
        // Default: add shadow
        activeBlock.classList.add('shadow-2xl');
    }
    // Also check for images inside block
    const img = activeBlock.querySelector('img');
    if (img) {
        if (img.classList.contains('drop-shadow-2xl')) {
            img.classList.remove('drop-shadow-2xl');
            img.classList.add('drop-shadow-none');
        } else if (img.classList.contains('drop-shadow-none')) {
            img.classList.remove('drop-shadow-none');
            img.classList.add('drop-shadow-lg');
        } else if (img.classList.contains('drop-shadow-lg')) {
            img.classList.remove('drop-shadow-lg');
            img.classList.add('drop-shadow-2xl');
        } else {
            img.classList.add('drop-shadow-2xl');
        }
    }
}

// Image Handling State
let currentImageTarget = null;
let mediaLibrary = []; // Array of { id, url, name, date }

function triggerUpload(el) {
    currentImageTarget = el;
    toggleMediaModal(true);
}
function updateImageSrc(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = e => {
            const img = input.parentElement.querySelector('img');
            if (img) {
                img.src = e.target.result;
                // Add resize handle to the image container
                initImageResize(input.parentElement);
            } else {
                // Fallback for wrappers without an <img> child (e.g. logo/text containers)
                input.parentElement.style.backgroundImage = `url(${e.target.result})`;
                input.parentElement.style.backgroundSize = 'cover';
                input.parentElement.style.backgroundPosition = 'center';
            }
        };
        reader.readAsDataURL(input.files[0]);
    }
}

function initImageResize(container) {
    // Check if handle already exists
    if (container.querySelector('.image-resize-handle')) return;

    // Make container position relative for absolute handle positioning
    container.style.position = 'relative';

    // Create resize handle
    const handle = document.createElement('div');
    handle.className = 'image-resize-handle';
    handle.innerHTML = '<i class="fa-solid fa-up-right-and-down-left-from-center" style="font-size:10px;color:white;"></i>';
    handle.style.display = 'flex';
    handle.style.alignItems = 'center';
    handle.style.justifyContent = 'center';
    container.appendChild(handle);

    let isResizing = false;
    let startX, startWidth;

    handle.addEventListener('mousedown', function (e) {
        e.stopPropagation();
        e.preventDefault();
        isResizing = true;
        startX = e.clientX;
        startWidth = container.offsetWidth;

        // Add visual feedback
        handle.style.opacity = '1';
        handle.style.background = '#22d3ee';

        function handleMouseMove(e) {
            if (!isResizing) return;
            e.preventDefault();

            const deltaX = e.clientX - startX;
            const newWidth = startWidth + deltaX;

            // Set minimum and maximum width
            if (newWidth >= 80 && newWidth <= 900) {
                container.style.width = newWidth + 'px';
                container.style.maxWidth = newWidth + 'px';
                // Remove Tailwind classes that might conflict
                container.classList.remove('max-w-[200px]', 'max-w-[280px]', 'max-w-[400px]', 'max-w-full', 'w-1/4', 'w-1/3', 'w-1/2', 'w-2/3', 'w-full');
            }
        }

        function handleMouseUp() {
            isResizing = false;
            handle.style.opacity = '';
            handle.style.background = '';
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        }

        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
    });
}

// Initialize resize handles for existing images on page load
document.addEventListener('DOMContentLoaded', () => {
    // Use a more reliable selector for image containers
    const imageContainers = document.querySelectorAll('[class*="group/img"]');
    imageContainers.forEach(container => {
        if (container.querySelector('img')) {
            initImageResize(container);
        }
    });
    // Also initialize on any div that contains an image inside builder-block
    document.querySelectorAll('.builder-block').forEach(block => {
        const imgWrapper = block.querySelector('div > img');
        if (imgWrapper && imgWrapper.parentElement) {
            initImageResize(imgWrapper.parentElement);
        }
    });
});

function initResize(e) { window.addEventListener('mousemove', doResize); window.addEventListener('mouseup', stopResize); }
function doResize(e) {
    const container = document.getElementById('card-container');
    const newWidth = e.clientX - container.getBoundingClientRect().left;
    if (newWidth > 320) container.style.width = newWidth + 'px';
}
function stopResize() { window.removeEventListener('mousemove', doResize); window.removeEventListener('mouseup', stopResize); }

function savePNG() {
    document.body.classList.add('is-exporting');
    deselectAll({ target: document.body });
    const node = document.getElementById('card-container');
    const productCard = document.getElementById('product-card');
    node.style.border = 'none';

    // Get the filename
    const filename = (document.getElementById('filename-input').value || 'card').replace(/[^a-zA-Z0-9_-]/g, '_');

    // Use html-to-image library
    return htmlToImage.toPng(productCard, {
        pixelRatio: 4, // High resolution export
        backgroundColor: null, // Transparent background
        style: {
            transform: 'none',
            boxShadow: 'none'
        },
        filter: (node) => {
            // Filter out any elements we don't want in the export
            if (node.classList && node.classList.contains('drag-handle')) {
                return false;
            }
            if (node.classList && node.classList.contains('image-resize-handle')) {
                return false;
            }
            return true;
        }
    })
        .then(function (dataUrl) {
            // Create download link
            const link = document.createElement('a');
            link.download = filename + '@4x.png';
            link.href = dataUrl;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            document.body.classList.remove('is-exporting');
            node.style.border = '';
        })
        .catch(function (error) {
            console.error('Export failed:', error);
            alert('Failed to export PNG. Please try again.');
            document.body.classList.remove('is-exporting');
            node.style.border = '';
        });
}
function saveHTML() {
    const filename = document.getElementById('filename-input').value || 'card';
    const clone = document.getElementById('product-card').cloneNode(true);
    clone.querySelectorAll('*').forEach(el => {
        el.classList.remove('builder-block', 'is-selected', 'dragging', 'drag-handle');
        el.removeAttribute('contenteditable');
        el.removeAttribute('draggable');
        el.removeAttribute('onclick');
        if (el.tagName === 'INPUT') el.remove();
        if (el.className.includes('drag-handle')) el.remove();
    });
    const root = document.documentElement;
    const accent = getComputedStyle(root).getPropertyValue('--accent').trim();
    const bg = getComputedStyle(root).getPropertyValue('--card-bg').trim();
    const text = getComputedStyle(root).getPropertyValue('--card-text').trim();
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${filename}</title><script src="https://cdn.tailwindcss.com"><\/script><link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;600;700&family=Oswald:wght@400;500;700&family=Playfair+Display:wght@400;700&family=Roboto+Mono:wght@400;500&display=swap" rel="stylesheet"><script>tailwind.config={theme:{extend:{colors:{'vial-accent':'${accent}','card-bg':'${bg}','card-text':'${text}'}}}}<\/script><style>body{background:#111;font-family:'Inter',sans-serif;display:flex;justify-content:center;padding:40px}#card-view{background-color:${bg};color:${text};width:900px;max-width:100%}.font-oswald{font-family:'Oswald'}.font-playfair{font-family:'Playfair Display'}.font-mono{font-family:'Roboto Mono'}</style></head><body><div id="card-view">${clone.innerHTML}</div></body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename + '.html';
    link.click();
}

// --- HISTORY SYSTEM (Undo/Redo) ---
const historyStack = [];
const redoStack = [];

function saveHistory() {
    const card = document.getElementById('product-card');
    if (!card) return;
    const state = {
        html: card.innerHTML,
        theme: {
            bg: document.documentElement.style.getPropertyValue('--card-bg'),
            text: document.documentElement.style.getPropertyValue('--card-text'),
            accent: document.documentElement.style.getPropertyValue('--accent')
        }
    };
    historyStack.push(state);
    if (historyStack.length > 20) historyStack.shift(); // Limit to 20
    redoStack.length = 0; // Clear redo

    // Trigger auto-save
    triggerAutoSave();
}

function undo() {
    if (historyStack.length === 0) return;
    const current = {
        html: document.getElementById('product-card').innerHTML,
        theme: {
            bg: document.documentElement.style.getPropertyValue('--card-bg'),
            text: document.documentElement.style.getPropertyValue('--card-text'),
            accent: document.documentElement.style.getPropertyValue('--accent')
        }
    };
    redoStack.push(current);
    const prev = historyStack.pop();
    restoreState(prev);
}

function redo() {
    if (redoStack.length === 0) return;
    const next = redoStack.pop();
    saveHistory(); // Save current to history before redo?? No, push current to history manually
    historyStack.push({
        html: document.getElementById('product-card').innerHTML,
        theme: {
            bg: document.documentElement.style.getPropertyValue('--card-bg'),
            text: document.documentElement.style.getPropertyValue('--card-text'),
            accent: document.documentElement.style.getPropertyValue('--accent')
        }
    });
    restoreState(next);
}

function restoreState(state) {
    const card = document.getElementById('product-card');
    card.innerHTML = state.html;
    if (state.theme.bg) updateTheme('bg', state.theme.bg);
    if (state.theme.text) updateTheme('text', state.theme.text);
    if (state.theme.accent) updateTheme('accent', state.theme.accent);

    // Re-attach listeners
    Array.from(card.children).forEach(child => {
        attachListeners(child);
        initDrag(child);
        const imgInput = child.querySelector('input[type="file"]');
        if (imgInput) imgInput.setAttribute('onchange', 'updateImageSrc(this)');
        const logoGroup = child.querySelector('.group\\/logo');
        if (logoGroup) logoGroup.setAttribute('onclick', 'triggerUpload(this)');
    });
}
// Hook into changes (simple approximation)
// In a real app we'd trigger saveHistory() on every modification. 
// For now, we'll expose Undo/Redo in UI and let major actions trigger it.

// --- Magic Paste Logic (LLM Agent) ---
function toggleMagicPaste() {
    const modal = document.getElementById('magic-modal');
    modal.classList.toggle('hidden');
    if (!modal.classList.contains('hidden')) {
        document.getElementById('magic-input').focus();
        // Load key if saved
        const savedKey = localStorage.getItem('dailyrx_openai_key');
        if (savedKey) document.getElementById('llm-key').value = savedKey;
    }
}

// --- Global Event Delegation ---
// Deleted - moved to attachListeners to handle propagation correctly

// --- TEMPLATE ENGINE & GENERATOR ---
const BASE_PALETTES = [
    { id: 'modern-blue', name: 'Modern Blue', bg: '#f8fafc', text: '#0f172a', accent: '#3b82f6' },
    { id: 'emerald', name: 'Emerald City', bg: '#f0fdf4', text: '#022c22', accent: '#10b981' },
    { id: 'purple', name: 'Royal Purple', bg: '#faf5ff', text: '#3b0764', accent: '#7e22ce' },
    { id: 'sunset', name: 'Sunset Blvd', bg: '#fff7ed', text: '#431407', accent: '#f97316' },
    { id: 'midnight', name: 'Midnight', bg: '#0f172a', text: '#f8fafc', accent: '#38bdf8' },
    { id: 'dark-matter', name: 'Dark Matter', bg: '#171717', text: '#e5e5e5', accent: '#a3a3a3' },
    { id: 'gold', name: 'Luxury Gold', bg: '#1c1917', text: '#fafaf9', accent: '#d4af37' },
    { id: 'forest', name: 'Deep Forest', bg: '#052e16', text: '#f0fdf4', accent: '#4ade80' },
    { id: 'rose', name: 'Rose Gold', bg: '#fff1f2', text: '#881337', accent: '#fb7185' },
    { id: 'slate', name: 'Clean Slate', bg: '#f8fafc', text: '#334155', accent: '#64748b' },
    { id: 'cyber', name: 'Cyberpunk', bg: '#09090b', text: '#e4e4e7', accent: '#d946ef' },
    { id: 'corporate', name: 'Corporate', bg: '#ffffff', text: '#111827', accent: '#1d4ed8' },
    { id: 'mint', name: 'Mint Fresh', bg: '#f0fdf9', text: '#134e4a', accent: '#2dd4bf' },
    { id: 'berry', name: 'Wild Berry', bg: '#fdf2f8', text: '#831843', accent: '#db2777' },
    { id: 'ocean', name: 'Deep Ocean', bg: '#ecfeff', text: '#164e63', accent: '#0891b2' },
    { id: 'monochrome', name: 'Monochrome', bg: '#fafafa', text: '#171717', accent: '#525252' },
    { id: 'neon', name: 'Neon Night', bg: '#000000', text: '#ffffff', accent: '#bef264' },
    { id: 'coral', name: 'Living Coral', bg: '#fff5f5', text: '#9b2c2c', accent: '#fc8181' },
    { id: 'indigo', name: 'Indigo', bg: '#eef2ff', text: '#312e81', accent: '#6366f1' },
    { id: 'bronze', name: 'Bronze', bg: '#292524', text: '#e7e5e4', accent: '#ca8a04' }
];

// Define core layouts that we can mix/match
// Define Advanced Layouts (Archetypes) based on reference
const LAYOUT_ARCHETYPES = [
    {
        name: 'Split Daily Classic',
        category: 'reta',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full min-h-[800px] flex border border-neutral-800/50 shadow-2xl overflow-hidden rounded-xl">
                    <div class="w-[40%] bg-zinc-950 text-white p-10 flex flex-col relative border-r border-white/5">
                         <div class="product-sidebar absolute top-0 bottom-0 left-0 w-8 bg-vial-accent flex items-center justify-center">
                              <span class="-rotate-90 whitespace-nowrap text-[10px] font-bold tracking-[0.2em] uppercase text-white/90" contenteditable="true">Product Catalog</span>
                         </div>
                         <div class="pl-8 h-full flex flex-col">
                             <div class="mb-12">
                                <h3 class="font-bold text-xl flex items-center gap-2 mb-1" contenteditable="true">Daily<span class="text-vial-accent">Rx</span></h3>
                                <h1 class="text-6xl font-black tracking-tight leading-none mb-2 mt-4" contenteditable="true">Reta</h1>
                                <p class="text-3xl font-light opacity-80" contenteditable="true">300mL, 20mg</p>
                             </div>
                             <div class="space-y-6 flex-1">
                                 <div><p class="font-bold text-xs mb-2 text-vial-accent uppercase tracking-wider" contenteditable="true">Overview:</p><p class="text-[11px] leading-relaxed text-zinc-400" contenteditable="true">Reta (Retatrutide) is a novel triple hormone receptor agonist designed for metabolic regulation.</p></div>
                                 <div class="p-4 bg-white/5 rounded border border-white/5 relative overflow-hidden"><div class="absolute top-0 right-0 w-8 h-8 bg-vial-accent/20 rounded-bl-xl"></div><p class="text-[10px] leading-relaxed text-zinc-500" contenteditable="true"><strong class="text-zinc-300 block mb-1">Mechanistic Insight:</strong>Different from short-acting analogs by providing prolonged receptor engagement.</p></div>
                                 <div class="space-y-2 pt-4 border-t border-white/5"><h4 class="text-[10px] font-bold uppercase text-zinc-500" contenteditable="true">Stats</h4><div class="grid grid-cols-2 gap-4"><div><div class="text-2xl font-mono" contenteditable="true">99.8%</div><div class="text-[9px] text-zinc-600 uppercase" contenteditable="true">Purity</div></div><div><div class="text-2xl font-mono" contenteditable="true">Stablity</div><div class="text-[9px] text-zinc-600 uppercase" contenteditable="true">Lyophilized</div></div></div></div>
                             </div>
                             <div class="mt-auto pt-8 flex justify-between items-end border-t border-white/5"><div class="text-[9px] text-zinc-600 font-mono" contenteditable="true">Page 15</div><div class="text-vial-accent text-lg opacity-50"><i class="fa-solid fa-flask-vial"></i></div></div>
                         </div>
                    </div>
                    <div class="w-[60%] bg-white text-slate-900 p-12 flex flex-col relative">
                        <div class="top-section mb-10 pl-4">
                            <div class="flex items-center gap-2 mb-2">
                                <i class="fa-solid fa-microscope text-xs text-vial-accent"></i>
                                <span class="text-[10px] font-bold uppercase tracking-widest text-slate-400" contenteditable="true">Clinical Data</span>
                            </div>
                            <h2 class="text-3xl font-black mb-6 text-slate-900 tracking-tight" contenteditable="true">Research Observations</h2>
                            
                            <!-- Cleaner Disclaimer -->
                            <div class="flex items-start gap-3 mb-8 pl-4 border-l-2 border-vial-accent/30 py-1">
                                <p class="text-[10px] italic text-slate-400 leading-snug" contenteditable="true">
                                    <span class="font-bold text-vial-accent not-italic">Note:</span> Mechanistic and exploratory research findings only. Not for clinical application.
                                </p>
                            </div>
                            <div class="grid grid-cols-1 gap-y-3 mb-8">
                                <div class="flex items-center gap-3 p-2 hover:bg-slate-50 rounded transition"><div class="w-2 h-2 rounded-full bg-vial-accent"></div><span class="text-sm font-bold text-slate-700" contenteditable="true">Multifaceted Metabolic Effects</span></div>
                                <div class="flex items-center gap-3 p-2 hover:bg-slate-50 rounded transition"><div class="w-2 h-2 rounded-full bg-vial-accent"></div><span class="text-sm font-bold text-slate-700" contenteditable="true">Enhanced Glycemic Control</span></div>
                                <div class="flex items-center gap-3 p-2 hover:bg-slate-50 rounded transition"><div class="w-2 h-2 rounded-full bg-vial-accent"></div><span class="text-sm font-bold text-slate-700" contenteditable="true">Weight Loss Promotion</span></div>
                                <div class="flex items-center gap-3 p-2 hover:bg-slate-50 rounded transition"><div class="w-2 h-2 rounded-full bg-vial-accent"></div><span class="text-sm font-bold text-slate-700" contenteditable="true">Improved Lipid Profile</span></div>
                            </div>
                        </div>
                        <div class="flex-1 relative rounded-3xl overflow-hidden bg-vial-accent flex items-center justify-center p-8 group/img cursor-pointer shadow-inner isolate" onclick="triggerUpload(this)">
                             <div class="absolute inset-0 bg-gradient-to-br from-vial-accent to-blue-600"></div>
                             <div class="absolute inset-x-0 bottom-0 h-[70%] bg-white/10" style="clip-path: ellipse(90% 60% at 50% 110%);"></div>
                             <img src="https://placehold.co/300x500/transparent/fff?text=Vial" class="relative z-10 h-64 object-contain drop-shadow-[0_25px_50px_rgba(0,0,0,0.5)] transform group-hover:scale-110 transition duration-500 ease-out">
                             <div class="absolute bottom-6 right-6 bg-white/90 backdrop-blur px-5 py-2.5 rounded-full shadow-xl text-xs font-bold text-vial-accent border border-white/50 flex items-center gap-2 max-w-xs transform group-hover:-translate-y-2 transition duration-300"><span class="w-2 h-2 bg-vial-accent rounded-full animate-pulse"></span><span contenteditable="true">Available in: 300mL, 20mg</span></div>
                             <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                        </div>
                    </div>
                </div>`
            }
        ]
    },
    {
        name: 'RETA Dark Mode',
        category: 'reta',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full flex bg-[#050505] text-white border border-white/10 rounded-xl overflow-hidden min-h-[700px]">
                    <div class="w-1/2 p-12 flex flex-col justify-center relative">
                        <div class="absolute top-0 left-0 w-full h-full bg-vial-accent/5 pointer-events-none"></div>
                        <div class="relative z-10">
                            <div class="inline-block px-3 py-1 border border-vial-accent text-vial-accent text-[10px] font-mono tracking-widest uppercase mb-6 rounded-full" contenteditable="true">Research Use Only</div>
                            <h1 class="text-8xl font-black tracking-tighter mb-2 leading-[0.9]" contenteditable="true">RETA<br><span class="text-white/20">TRUTIDE</span></h1>
                            <p class="text-xl text-neutral-400 font-light mb-8 max-w-md" contenteditable="true">The next generation of metabolic regulation. Triple agonist precision.</p>
                            <div class="grid grid-cols-2 gap-8 border-t border-white/10 pt-8">
                                <div><div class="text-3xl font-bold text-white mb-1" contenteditable="true">99.9%</div><div class="text-xs text-neutral-500 uppercase tracking-wider" contenteditable="true">Purity</div></div>
                                <div><div class="text-3xl font-bold text-white mb-1" contenteditable="true">300mg</div><div class="text-xs text-neutral-500 uppercase tracking-wider" contenteditable="true">Volume</div></div>
                                <div><div class="text-3xl font-bold text-white mb-1" contenteditable="true">USA</div><div class="text-xs text-neutral-500 uppercase tracking-wider" contenteditable="true">Origin</div></div>
                                <div><div class="text-3xl font-bold text-white mb-1" contenteditable="true">24hr</div><div class="text-xs text-neutral-500 uppercase tracking-wider" contenteditable="true">Shipping</div></div>
                            </div>
                        </div>
                    </div>
                    <div class="w-1/2 relative bg-neutral-900 group/img cursor-pointer" onclick="triggerUpload(this)">
                        <div class="absolute inset-0 bg-gradient-to-t from-[#050505] via-transparent to-transparent z-10"></div>
                        <img src="https://placehold.co/600x800/111/444?text=Dark+Vial" class="w-full h-full object-cover opacity-60 group-hover:opacity-80 transition duration-700">
                        <div class="absolute bottom-12 left-12 z-20">
                            <h3 class="text-2xl font-bold mb-2" contenteditable="true">Lab Grade Analysis</h3>
                            <button class="px-6 py-3 bg-vial-accent text-black font-bold uppercase text-xs tracking-wider roundedHover:scale-105 transition" contenteditable="true">View Datasheet</button>
                        </div>
                        <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                    </div>
                </div>`
            }
        ]
    },
    {
        name: 'RETA Medical Grid',
        category: 'reta',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full bg-white text-slate-800 p-8 rounded-xl border border-slate-200 shadow-xl">
                    <div class="flex justify-between items-center mb-8 border-b border-slate-100 pb-6">
                        <div class="flex items-center gap-4">
                            <div class="w-12 h-12 bg-vial-accent rounded-lg flex items-center justify-center text-white text-2xl"><i class="fa-solid fa-flask"></i></div>
                            <div>
                                <h1 class="text-2xl font-bold text-slate-900 leading-none" contenteditable="true">DailyRx Reta</h1>
                                <p class="text-xs text-slate-400 font-mono mt-1 uppercase tracking-wider" contenteditable="true">Ref: LC-120-X</p>
                            </div>
                        </div>
                        <div class="text-right">
                             <div class="text-[10px] uppercase font-bold text-slate-400 tracking-widest mb-1" contenteditable="true">Status</div>
                             <div class="px-3 py-1 bg-green-100 text-green-700 rounded-full text-xs font-bold uppercase tracking-wide flex items-center gap-2"><div class="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div> <span contenteditable="true">In Stock</span></div>
                        </div>
                    </div>
                    <div class="grid grid-cols-12 gap-6">
                        <div class="col-span-4 bg-slate-50 rounded-xl p-6 border border-slate-100 flex flex-col justify-between group/img cursor-pointer relative overflow-hidden" onclick="triggerUpload(this)">
                             <div class="absolute top-4 left-4 z-10"><span class="bg-white px-2 py-1 rounded text-[10px] font-bold shadow-sm text-slate-500" contenteditable="true">Front View</span></div>
                             <img src="https://placehold.co/400x600/transparent/cbd5e1?text=Product" class="h-64 object-contain mx-auto mix-blend-multiply drop-shadow-xl">
                             <div class="text-center mt-4 pt-4 border-t border-slate-200">
                                <p class="text-xs font-mono text-slate-500" contenteditable="true">300mL / 20mg Concentration</p>
                             </div>
                             <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                        </div>
                        <div class="col-span-8 grid grid-cols-2 gap-4">
                             <div class="p-5 bg-white border border-slate-100 rounded-lg"><h4 class="text-xs font-bold uppercase text-slate-400 mb-2" contenteditable="true">Molecular Mass</h4><p class="text-xl font-mono font-bold text-slate-900" contenteditable="true">4,812.52 Da</p></div>
                             <div class="p-5 bg-white border border-slate-100 rounded-lg"><h4 class="text-xs font-bold uppercase text-slate-400 mb-2" contenteditable="true">Purity Grade</h4><p class="text-xl font-mono font-bold text-vial-accent" contenteditable="true">> 99.8% (HPLC)</p></div>
                             <div class="p-5 bg-white border border-slate-100 rounded-lg"><h4 class="text-xs font-bold uppercase text-slate-400 mb-2" contenteditable="true">Formula</h4><p class="text-xl font-mono font-bold text-slate-900" contenteditable="true">C221H366N72O12</p></div>
                             <div class="p-5 bg-white border border-slate-100 rounded-lg"><h4 class="text-xs font-bold uppercase text-slate-400 mb-2" contenteditable="true">Storage</h4><p class="text-xl font-mono font-bold text-slate-900" contenteditable="true">-20Â°C (Frozen)</p></div>
                             <div class="col-span-2 p-6 bg-slate-900 text-white rounded-lg mt-2 relative overflow-hidden">
                                 <div class="absolute right-0 bottom-0 text-[100px] text-white/5 -mb-6 -mr-6"><i class="fa-solid fa-microscope"></i></div>
                                 <h3 class="text-lg font-bold mb-2 relative z-10" contenteditable="true">Research Application</h3>
                                 <p class="text-sm text-slate-400 leading-relaxed max-w-lg relative z-10" contenteditable="true">Investigates metabolic pathways involving GIP, GLP-1, and glucagon receptors. Intended for in-vitro analysis only.</p>
                             </div>
                        </div>
                    </div>
                </div>`
            }
        ]
    },
    {
        name: 'RETA Soft & Clean',
        category: 'reta',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full flex items-center justify-center min-h-[600px] bg-gradient-to-br from-indigo-50 to-purple-50 rounded-xl border border-white/50 shadow-sm p-12">
                     <div class="bg-white/80 backdrop-blur-xl rounded-3xl p-12 shadow-2xl border border-white flex gap-12 max-w-4xl w-full items-center">
                         <div class="w-1/2">
                             <span class="text-vial-accent font-bold tracking-widest uppercase text-xs mb-2 block" contenteditable="true">New Arrival</span>
                             <h1 class="text-6xl font-black text-slate-900 mb-6 tracking-tight" contenteditable="true">Reta<span class="text-slate-300">trutide</span></h1>
                             <p class="text-slate-500 leading-relaxed mb-8 text-lg" contenteditable="true">Experience the gold standard in peptide research purity. Rigorously tested for maximum stability.</p>
                             <div class="flex gap-4">
                                 <div class="px-6 py-3 rounded-full bg-vial-accent text-white font-bold shadow-lg shadow-vial-accent/30" contenteditable="true">Order Sample</div>
                                 <div class="px-6 py-3 rounded-full bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 transition cursor-pointer" contenteditable="true">View Specs</div>
                             </div>
                         </div>
                         <div class="w-1/2 relative group/img cursor-pointer" onclick="triggerUpload(this)">
                             <div class="absolute inset-0 bg-vial-accent/20 rounded-full blur-[60px] transform scale-75"></div>
                             <img src="https://placehold.co/400x400/transparent/555?text=Soft+Vial" class="relative z-10 w-full object-contain drop-shadow-2xl hover:rotate-3 transition duration-500">
                             <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                         </div>
                     </div>
                </div>`
            }
        ]
    },
    {
        name: 'Split Daily Pro',
        category: 'reta',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full min-h-[800px] flex border border-neutral-800/50 shadow-2xl overflow-hidden rounded-xl">
                    <!-- Left Panel (Dark) -->
                    <div class="w-[40%] bg-zinc-950 text-white p-10 flex flex-col relative border-r border-white/5">
                         <!-- Vertical Product Label -->
                         <div class="product-sidebar absolute top-0 bottom-0 left-0 w-8 bg-[${p.accent}] flex items-center justify-center">
                              <span class="-rotate-90 whitespace-nowrap text-[10px] font-bold tracking-[0.2em] uppercase text-white/90" contenteditable="true">Product Catalog</span>
                         </div>
                         <div class="pl-8 h-full flex flex-col">
                             <div class="mb-12">
                                <h3 class="font-bold text-xl flex items-center gap-2 mb-1" contenteditable="true">Daily<span class="text-[${p.accent}]">Rx</span></h3>
                                <h1 class="text-6xl font-black tracking-tight leading-none mb-2 mt-4" contenteditable="true">Reta</h1>
                                <p class="text-3xl font-light opacity-80" contenteditable="true">300mL, 20mg</p>
                             </div>
                             
                             <div class="space-y-6 flex-1">
                                 <div>
                                     <p class="font-bold text-xs mb-2 text-[${p.accent}] uppercase tracking-wider" contenteditable="true">Overview:</p>
                                     <p class="text-[11px] leading-relaxed text-zinc-400" contenteditable="true">Reta (Retatrutide) is a novel triple hormone receptor agonist (GIP, GLP-1, and glucagon receptors) designed for metabolic regulation. This high-concentration formula allows for precise dosing in experimental settings.</p>
                                 </div>
                                 <div class="p-4 bg-white/5 rounded border border-white/5 relative overflow-hidden">
                                      <div class="absolute top-0 right-0 w-8 h-8 bg-[${p.accent}]/20 rounded-bl-xl"></div>
                                      <p class="text-[10px] leading-relaxed text-zinc-500" contenteditable="true">
                                         <strong class="text-zinc-300 block mb-1">Mechanistic Insight:</strong>
                                         Different from short-acting analogs by providing prolonged receptor engagement, allowing researchers to explore how modified half-life influences downstream signaling.
                                      </p>
                                 </div>
                                 <div class="space-y-2 pt-4 border-t border-white/5">
                                      <h4 class="text-[10px] font-bold uppercase text-zinc-500" contenteditable="true">Compound Stats</h4>
                                      <div class="grid grid-cols-2 gap-4">
                                          <div>
                                              <div class="text-2xl font-mono" contenteditable="true">99.8%</div>
                                              <div class="text-[9px] text-zinc-600 uppercase" contenteditable="true">Purity (HPLC)</div>
                                          </div>
                                          <div>
                                              <div class="text-2xl font-mono" contenteditable="true">Stability</div>
                                              <div class="text-[9px] text-zinc-600 uppercase" contenteditable="true">Lyophilized</div>
                                          </div>
                                      </div>
                                 </div>
                             </div>
                             
                             <div class="mt-auto pt-8 flex justify-end items-center">
                                  <div class="flex items-center gap-2 text-zinc-600">
                                      <span class="text-[9px] uppercase tracking-widest opacity-60">Page</span>
                                      <span class="text-lg font-bold text-[${p.accent}]/80 font-mono" contenteditable="true">15</span>
                                  </div>
                             </div>
                         </div>
                    </div>
                    
                    <!-- Right Panel (Light) -->
                    <div class="w-[60%] bg-white text-slate-900 p-12 flex flex-col relative">
                        <div class="top-section mb-10">
                            <div class="flex justify-between items-end mb-6 border-b border-slate-100 pb-4">
                                <h2 class="text-2xl font-bold text-slate-900" contenteditable="true">Research Capabilities</h2>
                                <span class="text-[10px] uppercase font-bold text-[${p.accent}] tracking-widest bg-[${p.accent}]/5 px-2 py-1 rounded" contenteditable="true">Key Findings</span>
                            </div>
                            
                            <!-- Feature Grid -->
                            <div class="grid grid-cols-2 gap-4 mb-8">
                                <div class="p-4 rounded-xl bg-slate-50 border border-slate-100/50 hover:bg-slate-100 hover:border-slate-200 transition group/item">
                                    <div class="w-8 h-8 rounded-full bg-white shadow-sm flex items-center justify-center text-[${p.accent}] mb-3 group-hover/item:scale-110 transition border border-slate-100">
                                        <i class="fa-solid fa-chart-line"></i>
                                    </div>
                                    <h4 class="font-bold text-sm text-slate-800 mb-1" contenteditable="true">Metabolic Impact</h4>
                                    <p class="text-[11px] text-slate-500 leading-snug" contenteditable="true">Evaluation of glucose pathways in murine models.</p>
                                </div>
                                <div class="p-4 rounded-xl bg-slate-50 border border-slate-100/50 hover:bg-slate-100 hover:border-slate-200 transition group/item">
                                    <div class="w-8 h-8 rounded-full bg-white shadow-sm flex items-center justify-center text-[${p.accent}] mb-3 group-hover/item:scale-110 transition border border-slate-100">
                                        <i class="fa-solid fa-weight-scale"></i>
                                    </div>
                                    <h4 class="font-bold text-sm text-slate-800 mb-1" contenteditable="true">Lipid Profile</h4>
                                    <p class="text-[11px] text-slate-500 leading-snug" contenteditable="true">Assessment of lipolysis markers and retention.</p>
                                </div>
                                <div class="p-4 rounded-xl bg-slate-50 border border-slate-100/50 hover:bg-slate-100 hover:border-slate-200 transition group/item">
                                    <div class="w-8 h-8 rounded-full bg-white shadow-sm flex items-center justify-center text-[${p.accent}] mb-3 group-hover/item:scale-110 transition border border-slate-100">
                                        <i class="fa-solid fa-dna"></i>
                                    </div>
                                    <h4 class="font-bold text-sm text-slate-800 mb-1" contenteditable="true">Bioavailability</h4>
                                    <p class="text-[11px] text-slate-500 leading-snug" contenteditable="true">Comparative pharmacokinetics study data.</p>
                                </div>
                                <div class="p-4 rounded-xl bg-slate-50 border border-slate-100/50 hover:bg-slate-100 hover:border-slate-200 transition group/item">
                                    <div class="w-8 h-8 rounded-full bg-white shadow-sm flex items-center justify-center text-[${p.accent}] mb-3 group-hover/item:scale-110 transition border border-slate-100">
                                        <i class="fa-solid fa-microscope"></i>
                                    </div>
                                    <h4 class="font-bold text-sm text-slate-800 mb-1" contenteditable="true">Receptor Activity</h4>
                                    <p class="text-[11px] text-slate-500 leading-snug" contenteditable="true">Triple agonist binding affinity validation.</p>
                                </div>
                            </div>
                            
                            <!-- Subtle Compact Disclaimer -->
                            <div class="flex items-start gap-2 opacity-60 px-2">
                                <i class="fa-solid fa-info-circle text-[10px] mt-0.5"></i>
                                <p class="text-[9px] leading-tight italic" contenteditable="true">Mechanistic research data only. Not clinical claims.</p>
                            </div>
                        </div>
                        
                        <!-- Refined Image Area -->
                        <div class="flex-1 relative rounded-2xl overflow-hidden bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-8 group/img cursor-pointer border border-slate-100 shadow-inner" onclick="triggerUpload(this)">
                             <!-- Tech Grid Background -->

                             <div class="absolute inset-0 bg-gradient-to-t from-[${p.text}]/5 to-transparent"></div>
                             
                             <!-- Center Glow -->
                             <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 bg-[${p.accent}]/10 rounded-full blur-3xl"></div>
                             
                             <img src="https://placehold.co/300x500/transparent/334155?text=Vial" class="relative z-10 h-56 object-contain drop-shadow-2xl group-hover:scale-110 transition duration-500 ease-out">
                             
                             <!-- Professional Tag -->
                             <div class="absolute bottom-4 right-4 bg-white/80 backdrop-blur border border-slate-200 px-3 py-1.5 rounded-full shadow-sm flex items-center gap-2 group-hover:-translate-y-1 transition">
                                <div class="w-1.5 h-1.5 rounded-full bg-[${p.accent}]"></div>
                                <span class="text-[10px] font-bold text-slate-600 uppercase tracking-wider" contenteditable="true">Vial 300mL</span>
                             </div>
                             
                             <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                        </div>
                    </div>
                </div>`
            }
        ]
    },
    {
        name: 'Clinical Deep Dive',
        category: 'clinical',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full flex flex-col bg-white text-slate-800 border border-neutral-200 shadow-xl overflow-hidden rounded-xl">
                    <!-- Top Heavy Header -->
                    <div class="w-full bg-[${p.text}] text-white p-12 flex justify-between items-end relative overflow-hidden">
                        <div class="absolute inset-0 opacity-10" style="background-image: radial-gradient(white 1px, transparent 1px); background-size: 20px 20px;"></div>
                        <div class="relative z-10">
                            <div class="flex items-center gap-3 mb-4">
                                <div class="px-2 py-1 bg-[${p.accent}] rounded text-[10px] font-bold uppercase tracking-wider text-white" contenteditable="true">Research Peptide</div>
                                <div class="h-px w-20 bg-white/20"></div>
                            </div>
                            <h1 class="text-7xl font-bold tracking-tighter" contenteditable="true">CJC-1295</h1>
                            <div class="text-2xl font-light opacity-60 font-serif italic mt-2" contenteditable="true">with DAC Complex</div>
                        </div>
                        <div class="text-right relative z-10">
                            <div class="text-5xl font-mono font-bold text-[${p.accent}] mb-1" contenteditable="true">99%</div>
                            <div class="text-xs uppercase tracking-widest opacity-50" contenteditable="true">High Performance Liquid Chromatography</div>
                        </div>
                    </div>
                    
                    <!-- Content Grid -->
                    <div class="grid grid-cols-3 min-h-[500px] divide-x divide-slate-100">
                        <!-- Col 1: Details -->
                        <div class="col-span-1 p-10 bg-slate-50">
                            <div class="mb-8">
                                <h3 class="font-bold text-sm uppercase tracking-wider mb-4 border-b border-slate-200 pb-2" contenteditable="true">Technical Specs</h3>
                                <div class="space-y-4 text-xs font-mono text-slate-500">
                                    <div class="flex justify-between"><span contenteditable="true">Mol. Mass:</span> <span class="text-slate-900" contenteditable="true">3367.97</span></div>
                                    <div class="flex justify-between"><span contenteditable="true">Formula:</span> <span class="text-slate-900" contenteditable="true">C152H252N44O42</span></div>
                                    <div class="flex justify-between"><span contenteditable="true">Appearance:</span> <span class="text-slate-900" contenteditable="true">White Powder</span></div>
                                    <div class="flex justify-between"><span contenteditable="true">Source:</span> <span class="text-slate-900" contenteditable="true">Synthetic</span></div>
                                </div>
                            </div>
                            
                            <div class="p-6 bg-white rounded-xl shadow-sm border border-slate-100">
                                <i class="fa-solid fa-flask text-[${p.accent}] text-2xl mb-3"></i>
                                <p class="text-xs leading-relaxed text-slate-600" contenteditable="true">
                                    This peptide analogue of Growth Hormone Releasing Hormone (GHRH) shows improved stability and half-life pharmacokinetics.
                                </p>
                            </div>
                        </div>
                        
                        <!-- Col 2: Image Focus -->
                        <div class="col-span-1 border-r border-slate-100 bg-white flex flex-col justify-end relative group/img cursor-pointer" onclick="triggerUpload(this)">
                             <div class="absolute top-0 inset-x-0 h-32 bg-gradient-to-b from-slate-100 to-transparent"></div>
                             
                             <div class="flex-1 flex items-center justify-center p-8">
                                <img src="https://placehold.co/300x600/transparent/333?text=Vial" class="h-64 md:h-80 object-contain drop-shadow-2xl grayscale group-hover:grayscale-0 transition duration-500">
                             </div>
                             <div class="p-6 text-center border-t border-slate-100">
                                <span class="inline-block px-4 py-1 rounded-full bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-500" contenteditable="true">2mg / 5mg / 10mg</span>
                             </div>
                             <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                        </div>
                        
                        <!-- Col 3: Bullet points -->
                        <div class="col-span-1 p-10 bg-white flex flex-col justify-center">
                             <h3 class="font-bold text-xl mb-6 text-[${p.text}]" contenteditable="true">Key Observations</h3>
                             <ul class="space-y-6">
                                <li class="flex gap-4">
                                    <div class="text-[${p.accent}] font-bold text-xl">02</div>
                                    <div class="text-sm leading-snug text-slate-600" contenteditable="true">Significant increase in basal IGF-1 secretion levels.</div>
                                </li>
                                <li class="flex gap-4">
                                    <div class="text-[${p.accent}] font-bold text-xl">03</div>
                                    <div class="text-sm leading-snug text-slate-600" contenteditable="true">Preserved pulsatility of endogenous GH release.</div>
                                </li>
                             </ul>
                             <div class="mt-12 pt-6 border-t border-slate-100 flex justify-between items-center opacity-70">
                                 <img src="https://placehold.co/100x40/transparent/000?text=DailyRx" class="h-6">
                                 <span class="text-[10px] uppercase font-bold text-slate-400">Page 04</span>
                             </div>
                        </div>
                    </div>
                </div>`
            }
        ]
    },
    {
        name: 'Catalog Cover',
        category: 'catalog',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full h-[800px] flex relative bg-black text-white rounded-xl overflow-hidden border border-white/10">
                    <!-- Topographic Background -->
                    <div class="absolute inset-0 opacity-20 pointer-events-none" style="background-image: url('data:image/svg+xml,%3Csvg width=\\'100%\\' height=\\'100%\\' viewBox=\\'0 0 1000 1000\\' xmlns=\\'http://www.w3.org/2000/svg\\'%3E%3Cpath d=\\'M0,500 Q250,400 500,500 T1000,500 M0,600 Q250,500 500,600 T1000,600 M0,400 Q250,300 500,400 T1000,400 M0,700 Q250,600 500,700 T1000,700 M0,300 Q250,200 500,300 T1000,300 M0,800 Q250,700 500,800 T1000,800 M0,200 Q250,100 500,200 T1000,200\\' stroke=\\'white\\' stroke-width=\\'2\\' fill=\\'none\\'/%3E%3Cpath d=\\'M500,0 Q600,250 500,500 T500,1000 M400,0 Q500,250 400,500 T400,1000 M600,0 Q700,250 600,500 T600,1000 M300,0 Q400,250 300,500 T300,1000 M700,0 Q800,250 700,500 T700,1000 M200,0 Q300,250 200,500 T200,1000 M800,0 Q900,250 800,500 T800,1000 M100,0 Q200,250 100,500 T100,1000 M900,0 Q1000,250 900,500 T900,1000\\' stroke=\\'white\\' stroke-width=\\'2\\' fill=\\'none\\' opacity=\\'0.5\\'/%3E%3C/svg%3E'); background-size: cover;"></div>
                    
                    <!-- Left Sidebar Stripe -->
                    <div class="w-12 h-full bg-[#0099ff] flex items-center justify-center relative z-20 left-0 top-0 bottom-0 absolute">
                         <span class="-rotate-90 whitespace-nowrap text-[10px] font-bold tracking-[0.3em] uppercase text-white" contenteditable="true">Product Catalog</span>
                    </div>

                    <!-- Main Content -->
                    <div class="flex-1 pl-24 pr-12 py-24 flex flex-col justify-center relative z-10">
                        <div class="mb-12">
                             <h4 class="text-sm font-mono text-zinc-400 mb-4" contenteditable="true">dailyrxpeptides.com | Product Catalog 2026 | Â© DailyRx Peptides</h4>
                             <h1 class="text-9xl font-bold tracking-tight leading-[0.8] mb-0" contenteditable="true">Product<br>Catalog</h1>
                        </div>
                        
                        <!-- Floating Vials Composition -->
                        <div class="absolute right-[-100px] top-1/2 -translate-y-1/2 w-[600px] h-[600px] group/img cursor-pointer" onclick="triggerUpload(this)">
                             <!-- Glow Effect -->
                             <div class="absolute inset-0 bg-[#0099ff]/20 rounded-full blur-[100px]"></div>
                             <img src="https://placehold.co/600x600/transparent/0099ff?text=Floating+Vials" class="w-full h-full object-contain drop-shadow-2xl relative z-10 transform -rotate-12 group-hover:-rotate-6 transition duration-700 ease-out">
                             <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                        </div>
                        
                        <!-- Logo Top Right -->
                        <div class="absolute top-12 right-12">
                             <h2 class="text-4xl font-bold tracking-tight" contenteditable="true">Daily<span class="text-[#0099ff]">Rx</span></h2>
                        </div>
                    </div>
                </div>`
            }
        ]
    },
    {
        name: 'Table of Contents',
        category: 'catalog',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full min-h-[800px] flex relative bg-white text-black rounded-xl overflow-hidden border border-neutral-200">
                    <!-- Left Sidebar Stripe -->
                    <div class="w-12 h-full bg-[#0099ff] flex items-center justify-center relative z-20 shrink-0">
                         <span class="-rotate-90 whitespace-nowrap text-[10px] font-bold tracking-[0.3em] uppercase text-white" contenteditable="true">Product Catalog</span>
                    </div>

                    <!-- Main Content -->
                    <div class="flex-1 p-16 flex flex-col relative z-10">
                        <!-- Header -->
                        <div class="flex justify-between items-start mb-16">
                             <h1 class="text-6xl font-bold tracking-tight" contenteditable="true">Table of Contents</h1>
                             <h2 class="text-4xl font-bold tracking-tight" contenteditable="true">Daily<span class="text-[#0099ff]">Rx</span></h2>
                        </div>
                        
                        <!-- TOC Grid -->
                        <div class="flex gap-20 text-sm mb-auto">
                            <!-- Col 1 -->
                            <div class="flex-1 space-y-3 font-medium">
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">5-Amino-1MQ</span> <span class="text-zinc-500" contenteditable="true">Page 4</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">AOD-9604</span> <span class="text-zinc-500" contenteditable="true">Page 5</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">BPC-157</span> <span class="text-zinc-500" contenteditable="true">Page 8</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Cagrilintide</span> <span class="text-zinc-500" contenteditable="true">Page 10</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">CJC-1295</span> <span class="text-zinc-500" contenteditable="true">Page 14</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Epithalon</span> <span class="text-zinc-500" contenteditable="true">Page 18</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">GHK-CU</span> <span class="text-zinc-500" contenteditable="true">Page 20</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">GHRP-6</span> <span class="text-zinc-500" contenteditable="true">Page 22</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">GLOW</span> <span class="text-zinc-500" contenteditable="true">Page 23</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Hexarelin</span> <span class="text-zinc-500" contenteditable="true">Page 25</span></div>
                            </div>
                            
                            <!-- Col 2 -->
                            <div class="flex-1 space-y-3 font-medium">
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">IGF-1LR3</span> <span class="text-zinc-500" contenteditable="true">Page 26</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Ipamorelin</span> <span class="text-zinc-500" contenteditable="true">Page 27</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Kisspeptin</span> <span class="text-zinc-500" contenteditable="true">Page 29</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">KPV</span> <span class="text-zinc-500" contenteditable="true">Page 31</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Melanotan 2</span> <span class="text-zinc-500" contenteditable="true">Page 36</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">MOTS-C</span> <span class="text-zinc-500" contenteditable="true">Page 37</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">NAD+</span> <span class="text-zinc-500" contenteditable="true">Page 38</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Oxytocin</span> <span class="text-zinc-500" contenteditable="true">Page 39</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">PEG MGF</span> <span class="text-zinc-500" contenteditable="true">Page 40</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Pinealon</span> <span class="text-zinc-500" contenteditable="true">Page 41</span></div>
                            </div>
                            
                             <!-- Col 3 -->
                            <div class="flex-1 space-y-3 font-medium">
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">PT-141</span> <span class="text-zinc-500" contenteditable="true">Page 42</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Selank</span> <span class="text-zinc-500" contenteditable="true">Page 45</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Semaglutide</span> <span class="text-zinc-500" contenteditable="true">Page 47</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">SNAP-8</span> <span class="text-zinc-500" contenteditable="true">Page 48</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Sermorelin</span> <span class="text-zinc-500" contenteditable="true">Page 50</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">TB-500</span> <span class="text-zinc-500" contenteditable="true">Page 54</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Tesamorelin</span> <span class="text-zinc-500" contenteditable="true">Page 55</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Thymalin</span> <span class="text-zinc-500" contenteditable="true">Page 57</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">Tirzepatide</span> <span class="text-zinc-500" contenteditable="true">Page 60</span></div>
                                <div class="flex justify-between items-baseline border-b border-black/10 pb-1"><span contenteditable="true">VIP</span> <span class="text-zinc-500" contenteditable="true">Page 61</span></div>
                            </div>
                        </div>

                        <!-- Bottom Vials & Page Number -->
                        <div class="flex items-end justify-between mt-12 bg-black text-white p-8 rounded-xl relative overflow-hidden group/box" onclick="triggerUpload(this)">
                             <!-- Topo Pattern Overlay -->
                             <div class="absolute inset-0 opacity-20" style="background-image: url('data:image/svg+xml,%3Csvg width=\\'100%\\' height=\\'100%\\' viewBox=\\'0 0 1000 1000\\' xmlns=\\'http://www.w3.org/2000/svg\\'%3E%3Cpath d=\\'M0,500 Q250,400 500,500 T1000,500\\' stroke=\\'white\\' stroke-width=\\'2\\' fill=\\'none\\'/%3E%3C/svg%3E'); background-size: cover;"></div>
                             
                             <div class="relative z-10 w-1/3">
                                 <h3 class="text-2xl font-bold mb-1" contenteditable="true">Daily<span class="text-[#0099ff]">Rx</span></h3>
                                 <p class="text-[10px] text-zinc-400 font-mono" contenteditable="true">dailyrxpeptides.com</p>
                             </div>
                             
                             <!-- Box Image -->
                             <img src="https://placehold.co/400x200/222/FFF?text=Box+Set" class="absolute left-[-20px] bottom-[-40px] h-[180%] object-contain transform rotate-12 group-hover:rotate-6 transition duration-500">
                             
                             <div class="relative z-10 text-right">
                                 <span class="text-sm font-bold" contenteditable="true">Page 3</span>
                             </div>
                              <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                        </div>
                    </div>
                </div>`
            }
        ]
    },
    {
        name: 'Disclaimer Page',
        category: 'catalog',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full min-h-[800px] flex relative bg-black text-white rounded-xl overflow-hidden border border-white/10">
                    <!-- Topographic Background -->
                    <div class="absolute inset-0 opacity-10 pointer-events-none" style="background-image: url('data:image/svg+xml,%3Csvg width=\\'100%\\' height=\\'100%\\' viewBox=\\'0 0 1000 1000\\' xmlns=\\'http://www.w3.org/2000/svg\\'%3E%3Cpath d=\\'M0,500 Q250,400 500,500 T1000,500 M0,600 Q250,500 500,600 T1000,600 M0,400 Q250,300 500,400 T1000,400 M0,700 Q250,600 500,700 T1000,700 M0,300 Q250,200 500,300 T1000,300 M0,800 Q250,700 500,800 T1000,800 M0,200 Q250,100 500,200 T1000,200\\' stroke=\\'white\\' stroke-width=\\'2\\' fill=\\'none\\'/%3E%3Cpath d=\\'M500,0 Q600,250 500,500 T500,1000 M400,0 Q500,250 400,500 T400,1000 M600,0 Q700,250 600,500 T600,1000 M300,0 Q400,250 300,500 T300,1000 M700,0 Q800,250 700,500 T700,1000 M200,0 Q300,250 200,500 T200,1000 M800,0 Q900,250 800,500 T800,1000 M100,0 Q200,250 100,500 T100,1000 M900,0 Q1000,250 900,500 T900,1000\\' stroke=\\'white\\' stroke-width=\\'2\\' fill=\\'none\\' opacity=\\'0.5\\'/%3E%3C/svg%3E'); background-size: cover;"></div>
                    
                    <!-- Left Sidebar Stripe -->
                    <div class="w-12 h-full bg-[#0099ff] flex items-center justify-center relative z-20 shrink-0">
                         <span class="-rotate-90 whitespace-nowrap text-[10px] font-bold tracking-[0.3em] uppercase text-white" contenteditable="true">Product Catalog</span>
                    </div>

                    <!-- Main Content -->
                    <div class="flex-1 p-24 flex flex-col justify-center relative z-10">
                        <div class="max-w-3xl space-y-12">
                            <p class="text-xl leading-relaxed text-zinc-300 font-light" contenteditable="true">
                                *DailyRx Peptides products are intended for physician use only. They are provided strictly for research and educational purposes and are not approved by the FDA. These products are not intended to diagnose, treat, cure, or prevent any disease. Any statements regarding potential benefits are for informational purposes only and have not been evaluated by the Food and Drug Administration. Physicians are solely responsible for the appropriate use and administration of these products in accordance with all applicable laws and regulations.
                            </p>
                            
                            <p class="text-xl leading-relaxed text-zinc-300 font-light" contenteditable="true">
                                The statements made within this presentation have not been evaluated by the US Food and Drug Administration. The statements and the products of this company are not intended to diagnose, treat, cure or prevent any disease. DailyRx Peptides is not a compounding pharmacy or chemical compounding facility as defined under 503A of the Federal Food, Drug, and Cosmetic act. DailyRx Peptides is not an outsourcing facility as defined under 503B of the Federal Food, Drug, and Cosmetic act.
                            </p>
                        </div>
                        
                        <!-- Page Number -->
                        <div class="absolute bottom-12 right-12 text-[#9da3ae] text-sm font-mono tracking-widest uppercase rotate-90 origin-right" contenteditable="true">
                             DailyRx Peptides | Page 02
                        </div>
                    </div>
                </div>`
            }
        ]
    }
];

// Additional templates with updated categories
const ADDITIONAL_ARCHETYPES = [
    {
        name: 'Classic Header',
        category: 'promo',
        blocks: (p) => [
            { type: 'header', style: 'bar', title: 'DailyRx', subtitle: 'Peptide Tech' },
            {
                type: 'grid-2',
                content1: `<div class="p-4"><h2 class="text-3xl font-bold mb-2 text-[${p.accent}]">Product Name</h2><p class="opacity-70">Premium formulation designed for research.</p></div>`,
                content2: `<div class="p-4 flex justify-center group/img cursor-pointer" onclick="triggerUpload(this)"><img src="https://placehold.co/300x400/transparent/444?text=Vial" class="h-48 object-contain drop-shadow-lg"><input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)"></div>`
            },
            { type: 'footer' }
        ]
    },
    {
        name: 'Sidebar Contrast',
        category: 'reta',
        blocks: (p) => [
            {
                type: 'sidebar',
                content1: `<div class="w-1/3 bg-[${p.accent}] p-8 text-white flex flex-col justify-center h-full relative overflow-hidden">
                    <div class="absolute top-0 right-0 p-4 opacity-20 text-6xl font-black">Rx</div>
                    <h1 class="text-4xl font-extrabold mb-4 relative z-10" contenteditable="true">RETA</h1>
                    <div class="w-8 h-1 bg-white/50 mb-4 rounded relative z-10"></div>
                    <p class="text-xs font-mono opacity-80 relative z-10" contenteditable="true">Advanced<br>Research<br>Use Only</p>
               </div>`,
                content2: `<div class="w-2/3 p-0 relative h-full flex flex-col">
                    <div class="flex-1 p-8 flex items-center justify-center group/img cursor-pointer relative" onclick="triggerUpload(this)">
                        <div class="absolute inset-0 bg-gradient-to-tr from-white/5 to-transparent"></div>
                        <img src="https://placehold.co/400x400/transparent/444?text=Product" class="h-3/5 object-contain drop-shadow-2xl z-10">
                        <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                    </div>
                    <div class="p-6 border-t border-white/10 flex justify-between items-center">
                        <div class="text-xs opacity-50 font-mono">REF: 001-A</div>
                        <div class="px-3 py-1 rounded-full border border-[${p.accent}] text-[${p.accent}] text-[10px] font-bold uppercase">Available</div>
                    </div>
               </div>`
            }
        ]
    },
    {
        name: 'Circle Accent',
        category: 'promo',
        blocks: (p) => [
            { type: 'header', title: 'DailyRx', subtitle: 'Laboratory' },
            {
                type: 'grid-2',
                content1: `<div class="p-8 flex flex-col justify-center">
                    <span class="text-[${p.accent}] font-bold tracking-widest text-xs uppercase mb-2">New Arrival</span>
                    <h1 class="text-5xl font-black mb-4 leading-none" contenteditable="true">Peptide<br>Vial 01</h1>
                    <p class="opacity-60 text-sm mb-6 max-w-xs" contenteditable="true">Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>
                    <div class="flex gap-4 items-center">
                        <div class="px-3 py-1 rounded bg-[${p.accent}]/10 border border-[${p.accent}]/20 text-[${p.accent}] text-xs font-bold uppercase">In Stock</div>
                        <div class="text-xs opacity-50 font-mono">SEQ: 884-X</div>
                    </div>
                 </div>`,
                content2: `<div class="relative h-80 flex items-center justify-center group/img cursor-pointer overflow-hidden p-4" onclick="triggerUpload(this)">
                    <div class="absolute w-64 h-64 bg-[${p.accent}]/20 rounded-full blur-2xl top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 pointer-events-none"></div>
                    <div class="absolute w-56 h-56 bg-[${p.accent}] rounded-full top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 shadow-inner pointer-events-none"></div>
                    <img src="https://placehold.co/200x400/transparent/fff?text=Vial" class="relative h-64 object-contain drop-shadow-2xl z-10">
                    <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                 </div>`
            }
        ]
    },
    {
        name: 'Floating Card',
        category: 'promo',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full h-full p-8 flex items-center justify-center bg-[${p.accent}]/5">
                    <div class="bg-[${p.bg}] rounded-2xl shadow-2xl p-8 w-full border border-white/10 relative overflow-hidden">
                        <div class="absolute top-0 left-0 w-full h-2 bg-[${p.accent}]"></div>
                        <div class="flex gap-8 items-center">
                            <div class="w-1/3 group/img cursor-pointer relative" onclick="triggerUpload(this)">
                                <div class="aspect-square bg-[${p.accent}]/10 rounded-xl flex items-center justify-center">
                                    <img src="https://placehold.co/200x200/transparent/444?text=Img" class="w-2/3 object-contain mix-blend-multiply opacity-80">
                                </div>
                                <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                            </div>
                            <div class="w-2/3">
                                <h2 class="text-3xl font-black mb-1 text-[${p.text}]" contenteditable="true">Product Name</h2>
                                <p class="text-[${p.accent}] font-bold text-xs uppercase mb-4" contenteditable="true">Research Grade</p>
                                <p class="opacity-60 text-sm leading-relaxed mb-4" contenteditable="true">Ideally suited for metabolic research studies.</p>
                                <div class="flex gap-4">
                                     <div class="text-center"><span class="block text-lg font-bold">5mg</span><span class="text-[10px] opacity-50 uppercase">Size</span></div>
                                     <div class="text-center"><span class="block text-lg font-bold">99%</span><span class="text-[10px] opacity-50 uppercase">Purity</span></div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>`
            }
        ]
    },
    {
        name: 'Tech Grid',
        category: 'clinical',
        blocks: (p) => [
            { type: 'header', title: 'SPECIFICATION', subtitle: 'Doc 2.0' },
            {
                type: 'grid-3',
                content: `<div class="p-6 border border-white/10 rounded bg-white/5 mx-2"><div class="text-[${p.accent}] text-2xl mb-2"><i class="fa-solid fa-flask"></i></div><h4 class="font-bold text-sm mb-1">Purity</h4><p class="text-xs opacity-60">HPLC > 99%</p></div>
                          <div class="p-6 border border-white/10 rounded bg-white/5 mx-2"><div class="text-[${p.accent}] text-2xl mb-2"><i class="fa-solid fa-weight-scale"></i></div><h4 class="font-bold text-sm mb-1">Mass</h4><p class="text-xs opacity-60">4852.12 Da</p></div>
                          <div class="p-6 border border-white/10 rounded bg-white/5 mx-2"><div class="text-[${p.accent}] text-2xl mb-2"><i class="fa-solid fa-temperature-low"></i></div><h4 class="font-bold text-sm mb-1">Storage</h4><p class="text-xs opacity-60">-20C</p></div>`
            },
            { type: 'grid-2', content1: `<div class="p-8"><p class="text-sm">Detailed handling instructions included.</p></div>`, content2: `<div class="p-8 group/img cursor-pointer" onclick="triggerUpload(this)"><img src="https://placehold.co/400x200/transparent/444?text=Chart" class="w-full rounded bg-white/5 border border-white/10"><input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)"></div>` },
            { type: 'footer' }
        ]
    },
    {
        name: 'Dark Luxury',
        category: 'reta',
        blocks: (p) => [
            {
                type: 'sidebar',
                content1: `<div class="w-1/2 p-12 bg-neutral-900 border-r border-[#333] flex flex-col justify-center">
                    <div class="mb-8 p-4 border border-[${p.accent}] rounded w-max"><h1 class="text-2xl font-serif text-[${p.accent}]" contenteditable="true">DailyRx</h1></div>
                    <h2 class="text-4xl text-white font-light tracking-wide mb-4" contenteditable="true">RETA</h2>
                    <p class="text-gray-400 text-sm leading-loose" contenteditable="true">The gold standard in research peptides. Uncompromised quality.</p>
                 </div>`,
                content2: `<div class="w-1/2 bg-[#0a0a0a] relative group/img cursor-pointer items-center justify-center flex" onclick="triggerUpload(this)">
                     <div class="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[${p.accent}]/20 to-transparent pointer-events-none"></div>
                     <img src="https://placehold.co/400x600/transparent/fff?text=Vial" class="h-3/4 object-contain drop-shadow-[0_20px_50px_rgba(255,255,255,0.1)] z-10">
                     <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                 </div>`
            }
        ]
    },
    {
        name: 'Lab Focus',
        category: 'clinical',
        blocks: (p) => [
            { type: 'header', style: 'minimal', title: 'Compound Name', subtitle: '5mg / 2mL' },
            {
                type: 'grid-2',
                content1: `<div class="relative h-96 flex items-center justify-center p-8 group/img cursor-pointer" onclick="triggerUpload(this)">
                      <div class="absolute w-80 h-80 rounded-full bg-white shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] z-0"></div>
                      <img src="https://placehold.co/300x500/transparent/444?text=Vial" class="relative z-10 h-64 object-contain">
                      <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                 </div>`,
                content2: `<div class="flex flex-col justify-center h-full space-y-6">
                      <div class="space-y-2">
                          <h2 class="text-3xl font-bold tracking-tight text-[${p.text}]" contenteditable="true">DailyRx Reta - 300mL</h2>
                          <div class="h-1 w-12 bg-[${p.accent}] rounded"></div>
                      </div>
                      <p class="text-sm opacity-70 leading-relaxed" contenteditable="true">Reta (also referred to as LC-120) is an experimental research peptide analog examined for its influence on metabolic, endocrine, and energy-regulation pathways.</p>
                      <div>
                          <h4 class="text-xs font-bold uppercase tracking-wider opacity-50 mb-3">Observations / Benefits</h4>
                          <ul class="space-y-2 text-sm">
                              <li class="flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full bg-[${p.accent}]"></span><span contenteditable="true">Metabolic: Impacts glucose metabolism.</span></li>
                              <li class="flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full bg-[${p.accent}]"></span><span contenteditable="true">Body Comp: Influence on lipid utilization.</span></li>
                          </ul>
                      </div>
                 </div>`
            },
            { type: 'footer' }
        ]
    },
    {
        name: 'Soft Card',
        category: 'promo',
        blocks: (p) => [
            { type: 'header', style: 'minimal', title: 'DailyRx', subtitle: 'Peptide' },
            {
                type: 'custom',
                html: `<div class="w-full p-8 flex gap-8">
                      <div class="w-1/2 bg-[${p.accent}]/5 rounded-[2rem] p-8 flex flex-col items-center justify-center relative group/img cursor-pointer transition hover:bg-[${p.accent}]/10" onclick="triggerUpload(this)">
                           <div class="absolute top-6 right-6 w-12 h-12 rounded-full bg-white flex items-center justify-center shadow-sm text-[${p.accent}]"><i class="fa-solid fa-flask"></i></div>
                           <img src="https://placehold.co/300x400/transparent/444?text=Vial" class="h-64 object-contain drop-shadow-xl mix-blend-multiply">
                           <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                           <div class="mt-6 text-center">
                                <span class="px-3 py-1 bg-white rounded-full text-[10px] font-bold uppercase tracking-wider shadow-sm text-neutral-500" contenteditable="true"> Lyophilized </span>
                           </div>
                      </div>
                      <div class="w-1/2 py-8 flex flex-col justify-center">
                           <h1 class="text-4xl font-black mb-4 tracking-tight" contenteditable="true">BPC-157</h1>
                           <div class="flex gap-4 mb-6 text-sm text-neutral-500 font-medium">
                               <span contenteditable="true">5mg / Vial</span>
                               <span>&bull;</span>
                               <span contenteditable="true">Research Grd</span>
                           </div>
                           <p class="mb-8 leading-relaxed opacity-80" contenteditable="true">Body Protection Compound-157 is a pentadecapeptide composed of 15 amino acids.</p>
                           <div class="bg-[${p.bg}] border border-neutral-200 rounded-xl p-4 flex gap-4">
                                <div class="flex-1 text-center border-r border-neutral-100">
                                    <div class="text-[10px] uppercase text-neutral-400 font-bold mb-1" contenteditable="true">Concentration</div>
                                    <div class="font-bold text-lg" contenteditable="true">2mg/mL</div>
                                </div>
                                <div class="flex-1 text-center">
                                    <div class="text-[10px] uppercase text-neutral-400 font-bold mb-1" contenteditable="true">Purity</div>
                                    <div class="font-bold text-lg" contenteditable="true">>99%</div>
                                </div>
                           </div>
                      </div>
                 </div>`
            },
            { type: 'footer' }
        ]
    },
    {
        name: 'Catalog Sidebar',
        category: 'catalog',
        blocks: (p) => [
            {
                type: 'custom',
                html: `<div class="w-full flex min-h-[600px] border border-black/5 bg-white overflow-hidden rounded-xl shadow-sm">
                        <div class="w-1/3 flex flex-col border-r border-black/5">
                            <div class="bg-[${p.text}] text-[${p.bg}] p-8 pt-10 relative overflow-hidden h-64 flex flex-col justify-between">
                                <h1 class="font-serif text-2xl font-bold opacity-50" contenteditable="true">DailyRx</h1>
                                <div>
                                    <h2 class="text-5xl font-black tracking-tighter text-[${p.accent}] mb-1" contenteditable="true">Reta</h2>
                                    <p class="font-mono text-xs opacity-60 tracking-wider" contenteditable="true">300mL / 20mg</p>
                                </div>
                            </div>
                            <div class="flex-1 bg-stone-50 p-8 text-[${p.text}] flex flex-col">
                                <div class="mb-8">
                                    <h4 class="font-bold text-[10px] uppercase tracking-wider mb-3 opacity-40" contenteditable="true">Overview</h4>
                                    <p class="text-[11px] leading-relaxed opacity-80" contenteditable="true">Reta (Retatrutide) is a novel triple hormone receptor agonist designed for research into metabolic regulation.</p>
                                </div>
                            </div>
                        </div>
                        <div class="w-2/3 p-10 flex flex-col bg-white text-[${p.text}] relative">
                            <div class="flex justify-between items-start mb-10">
                                <div>
                                    <h3 class="font-bold text-xl mb-2" contenteditable="true">Observations / Benefits</h3>
                                </div>
                            </div>
                            <div class="flex gap-8 h-full">
                                <div class="w-1/2 pt-4">
                                     <ul class="space-y-3 text-xs">
                                            <li class="flex items-start gap-3"><div class="mt-0.5 w-1.5 h-1.5 rounded-full bg-[${p.accent}] shrink-0"></div><span contenteditable="true">Multifaceted Metabolic Effects</span></li>
                                            <li class="flex items-start gap-3"><div class="mt-0.5 w-1.5 h-1.5 rounded-full bg-[${p.accent}] shrink-0"></div><span contenteditable="true">Enhanced Glycemic Control</span></li>
                                            <li class="flex items-start gap-3"><div class="mt-0.5 w-1.5 h-1.5 rounded-full bg-[${p.accent}] shrink-0"></div><span contenteditable="true">Weight Loss Promotion</span></li>
                                     </ul>
                                </div>
                                <div class="w-1/2 relative rounded-2xl overflow-hidden shadow-2xl group/img cursor-pointer" onclick="triggerUpload(this)">
                                     <div class="absolute inset-0 bg-gradient-to-tr from-[${p.accent}] to-[#3b82f6]"></div>
                                     <div class="absolute inset-0 flex flex-col items-center justify-center p-6 z-10">
                                          <img src="https://placehold.co/300x500/transparent/fff?text=Vial" class="h-48 object-contain drop-shadow-lg mb-4">
                                     </div>
                                     <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                                </div>
                            </div>
                        </div>
                   </div>`
            }
        ]
    }
];

// Merge additional archetypes into main array
LAYOUT_ARCHETYPES.push(...ADDITIONAL_ARCHETYPES);



// --- Bookmarks Logic ---
const BOOKMARKED_TEMPLATES = new Set(JSON.parse(localStorage.getItem('dailyrx_bookmarks') || '[]'));

function toggleBookmark(id, e) {
    if (e) e.stopPropagation();

    if (BOOKMARKED_TEMPLATES.has(id)) {
        BOOKMARKED_TEMPLATES.delete(id);
    } else {
        BOOKMARKED_TEMPLATES.add(id);
    }

    localStorage.setItem('dailyrx_bookmarks', JSON.stringify(Array.from(BOOKMARKED_TEMPLATES)));

    // Refresh view to update icons
    filterTemplates();
}

// Generate 50+ Templates
const TEMPLATES_LIBRARY = [
    // Keep 'Reta' as a Premium Hardcoded Template
    {
        id: 'clin-reta', name: 'Reta (Ref Image)', cat: 'premium', palette: 'modern-blue', theme: { bg: '#ffffff', text: '#0f172a', accent: '#3b82f6' }, blocks: [
            { type: 'header', title: 'Reta', subtitle: '300mL, 20mg' },
            {
                type: 'custom', html: `<div class="w-full grid grid-cols-1 lg:grid-cols-12 gap-0 min-h-[600px] border border-stone-200 rounded-3xl overflow-hidden shadow-2xl">
                <!-- LEFT DARK SIDEBAR (35%) -->
                <div class="col-span-12 lg:col-span-4 bg-zinc-950 text-white p-10 flex flex-col justify-between relative overflow-hidden">
                    <div class="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-[80px] pointer-events-none"></div>
                    
                    <div class="relative z-10 space-y-8">
                        <div>
                            <div class="flex items-center gap-2 mb-4">
                                <span class="text-emerald-400 font-bold text-xs tracking-widest uppercase">Daily Rx</span>
                            </div>
                            <h1 class="text-7xl font-black tracking-tighter leading-[0.85] mb-2" contenteditable="true">GPL-R<br><span class="text-4xl font-bold tracking-tight opacity-70">(Retatrutide)</span></h1>
                            <p class="font-mono text-sm opacity-50 mt-2" contenteditable="true" data-block-type="subtitle">3mL, 20mg, 30mg, 60mg</p>
                        </div>
                        
                        <div class="border-t border-white/10 pt-6">
                            <h3 class="text-[10px] font-bold text-emerald-500 uppercase tracking-widest mb-3" contenteditable="true">Overview:</h3>
                            <p class="text-xs leading-relaxed opacity-60 font-light" contenteditable="true" data-block-type="overview">Simultaneously activates three metabolic receptors (GLP-1, GIP, GCGR) to synergistically enhance insulin secretion, suppress appetite, and increase energy expenditure/lipid metabolism.</p>
                        </div>

                        <div class="bg-white/5 border border-white/5 p-4 rounded-lg backdrop-blur-md">
                            <h4 class="text-[10px] font-bold opacity-80 mb-1" contenteditable="true">Mechanistic Insight:</h4>
                            <p class="text-[9px] opacity-50 leading-relaxed" contenteditable="true" data-block-type="mechanism">Different from short-acting analogs by providing prolonged receptor engagement, allowing researchers to explore how modified half-life influences signaling.</p>
                        </div>
                    </div>

                    <div class="relative z-10 mt-12 grid grid-cols-2 gap-4 border-t border-white/10 pt-6">
                        <div>
                            <div class="text-3xl font-bold" contenteditable="true">99.8%</div>
                            <div class="text-[8px] uppercase tracking-widest opacity-40" contenteditable="true">Purity (HPLC)</div>
                        </div>
                        <div>
                            <div class="text-lg font-mono" contenteditable="true">Stability</div>
                            <div class="text-[8px] uppercase tracking-widest opacity-40" contenteditable="true">Lyophilized</div>
                        </div>
                    </div>
                </div>

                <!-- RIGHT LIGHT AREA (65%) -->
                <div class="col-span-12 lg:col-span-8 bg-white p-10 flex flex-col relative">
                    <!-- Modern Header for Content -->
                    <div class="mb-10">
                         <h2 class="text-2xl font-black text-slate-900 mb-6 flex items-center gap-3" contenteditable="true">
                            Observations/Benefits May Include
                         </h2>
                         
                         <!-- Disclaimer Banner -->
                         <div class="bg-slate-50 border border-slate-100 rounded-lg p-4 flex gap-3 items-start mb-8">
                             <div class="mt-0.5 text-emerald-500"><i class="fa-solid fa-circle-info"></i></div>
                             <p class="text-[10px] text-slate-400 italic leading-snug" contenteditable="true">*The following summarizes mechanistic and exploratory research findings only. They do not imply clinical benefit, safety, or therapeutic use.</p>
                         </div>

                         <!-- Modern List with Icons -->
                         <div class="grid grid-cols-1 gap-4">
                             <div class="group flex items-center gap-4 p-3 rounded-xl hover:bg-slate-50 transition border border-transparent hover:border-slate-100">
                                 <div class="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.5)]"></div>
                                 <div class="font-bold text-slate-700 text-sm" contenteditable="true">Multifaceted Metabolic Effects</div>
                             </div>
                              <div class="group flex items-center gap-4 p-3 rounded-xl hover:bg-slate-50 transition border border-transparent hover:border-slate-100">
                                 <div class="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.5)]"></div>
                                 <div class="font-bold text-slate-700 text-sm" contenteditable="true">Enhanced Glycemic Control</div>
                             </div>
                              <div class="group flex items-center gap-4 p-3 rounded-xl hover:bg-slate-50 transition border border-transparent hover:border-slate-100">
                                 <div class="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.5)]"></div>
                                 <div class="font-bold text-slate-700 text-sm" contenteditable="true">Significant Weight Loss Promotion</div>
                             </div>
                              <div class="group flex items-center gap-4 p-3 rounded-xl hover:bg-slate-50 transition border border-transparent hover:border-slate-100">
                                 <div class="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.5)]"></div>
                                 <div class="font-bold text-slate-700 text-sm" contenteditable="true">Improved Lipid Profile</div>
                             </div>
                         </div>
                    </div>

                    <!-- Hero Visual -->
                    <div class="mt-auto relative rounded-3xl overflow-hidden h-64 shadow-2xl group/img cursor-pointer" onclick="triggerUpload(this)">
                        <div class="absolute inset-0 bg-gradient-to-br from-emerald-400 via-teal-500 to-blue-600"></div>
                        <div class="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10 mix-blend-overlay"></div>
                        
                        <!-- Floating Detail -->
                        <div class="absolute top-6 left-6 w-10 h-10 rounded-full bg-white/20 backdrop-blur border border-white/30 flex items-center justify-center text-white">
                            <i class="fa-solid fa-plus"></i>
                        </div>

                        <!-- Main Text Center -->
                        <div class="absolute inset-0 flex items-center justify-center">
                             <h3 class="text-5xl font-bold text-white tracking-tight drop-shadow-lg" contenteditable="true">Vial</h3>
                        </div>

                        <!-- Pill Badge -->
                        <div class="absolute bottom-6 right-6 bg-white px-4 py-2 rounded-full shadow-lg flex items-center gap-2">
                            <div class="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
                            <span class="text-[10px] font-bold text-slate-600 uppercase tracking-wider" contenteditable="true">Available in: 300mL, 20mg</span>
                        </div>
                        <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                    </div>

                </div>
            </div>` },
            { type: 'footer' }
        ]
    }
];

// Procedural Generation
let templateCounter = 1;

try {
    if (typeof BASE_PALETTES !== 'undefined' && typeof LAYOUT_ARCHETYPES !== 'undefined') {
        // Use only ONE palette (Modern Blue) to avoid 400+ duplicate templates
        const defaultPal = BASE_PALETTES[0]; // Modern Blue

        LAYOUT_ARCHETYPES.forEach(layout => {
            try {
                const templateId = `gen-${templateCounter++}`;
                const cat = layout.category || 'reta';

                if (layout.blocks) {
                    const blocks = layout.blocks(defaultPal);
                    TEMPLATES_LIBRARY.push({
                        id: templateId,
                        name: layout.name,
                        cat: cat,
                        palette: defaultPal.id,
                        theme: { bg: defaultPal.bg, text: defaultPal.text, accent: defaultPal.accent },
                        blocks: blocks
                    });
                }
            } catch (err) {
                console.error('Failed to generate template:', layout.name, err);
            }
        });
    }
} catch (e) {
    console.error('Template Generation Failed:', e);
}

console.log('Generated ' + TEMPLATES_LIBRARY.length + ' templates.');

function toggleTemplatesModal() {
    const modal = document.getElementById('templates-modal');
    if (!modal) {
        console.error('Template modal not found in DOM');
        return;
    }
    modal.classList.toggle('hidden');
    if (!modal.classList.contains('hidden')) {
        // Reset or standard load
        filterTemplates();
    } else {
        closeInlineTemplatePreview();
    }
}

let previewTemplateId = null;

function renderTemplatePreviewCanvas(t, canvas) {
    if (!t || !canvas) return;
    canvas.innerHTML = '';

    const previewCard = document.createElement('div');
    previewCard.className = 'min-h-[700px] relative flex flex-wrap content-start font-inter';
    previewCard.style.width = '100%';
    previewCard.style.pointerEvents = 'none';
    previewCard.style.userSelect = 'none';
    renderTemplateIntoCard(t, previewCard, false);
    canvas.appendChild(previewCard);
}

function buildTemplatePreviewMarkup(t, scale = 0.25) {
    const safeScale = Math.max(0.15, Math.min(1, scale));
    const scalePercent = (1 / safeScale) * 100;
    const accent = t.theme?.accent || '#3b82f6';
    const bg = t.theme?.bg || '#f8fafc';
    const text = t.theme?.text || '#0f172a';

    let html = `<div style="width:${scalePercent}%; height:${scalePercent}%; transform:scale(${safeScale}); transform-origin:top left; background:${bg}; color:${text}; font-family:'Inter',sans-serif;" class="flex flex-col p-4 pointer-events-none select-none">`;

    try {
        t.blocks.forEach(b => {
            if (!b) return;
            if (b.type === 'header') {
                html += `<div class="w-full px-8 py-6 mb-4 flex justify-between items-start border-b border-gray-500/10">
                    <div class="font-extrabold text-5xl">${b.title || 'Brand'}</div>
                    <div class="text-xl opacity-50">DailyRx</div>
                 </div>`;
            } else if (b.type === 'image' || (b.type && b.type.includes('grid')) || b.type === 'sidebar' || b.type === 'custom') {
                let sizeClass = b.style === 'hero' ? 'h-64' : 'h-32';
                if ((b.type && b.type.includes('grid')) || b.type === 'sidebar' || b.type === 'custom') sizeClass = 'h-40';
                html += `<div class="w-full ${sizeClass} mb-4 rounded bg-[${accent}]/10 border border-[${accent}]/20 flex items-center justify-center">
                    <div class="w-12 h-12 rounded-full bg-[${accent}]/20"></div>
                 </div>`;
            } else if (b.type === 'text') {
                html += `<div class="mb-4 space-y-2 px-8">
                    <div class="h-4 w-1/3 bg-current opacity-20 rounded"></div>
                    <div class="h-2 w-full bg-current opacity-10 rounded"></div>
                    <div class="h-2 w-2/3 bg-current opacity-10 rounded"></div>
                 </div>`;
            } else if (b.type === 'list') {
                html += `<div class="mb-4 px-8 space-y-2">
                    <div class="flex gap-2"><div class="w-2 h-2 rounded-full bg-[${accent}]"></div><div class="h-2 w-1/2 bg-current opacity-20 rounded"></div></div>
                    <div class="flex gap-2"><div class="w-2 h-2 rounded-full bg-[${accent}]"></div><div class="h-2 w-1/3 bg-current opacity-20 rounded"></div></div>
                 </div>`;
            } else if (b.type === 'footer') {
                html += `<div class="mt-auto pt-4 border-t border-gray-500/10 flex justify-between px-8"><div class="h-2 w-20 bg-current opacity-20"></div></div>`;
            }
        });
    } catch (err) {
        console.warn('Template preview build error', err);
    }

    html += `</div>`;
    return html;
}

function renderTemplateIntoCard(t, card, interactive = true) {
    if (!t || !card) return;

    card.innerHTML = '';
    card.classList.remove('font-inter', 'font-oswald', 'font-playfair', 'font-mono');

    const theme = t.theme || {};
    const bg = theme.bg || '#f8fafc';
    const text = theme.text || '#0f172a';
    const accent = theme.accent || '#3b82f6';

    card.style.setProperty('--card-bg', bg);
    card.style.setProperty('--card-text', text);
    card.style.setProperty('--accent', accent);
    card.style.backgroundColor = bg;
    card.style.color = text;

    if (theme.font) card.classList.add(theme.font);
    else card.classList.add('font-inter');

    t.blocks.forEach(b => {
        if (b.type === 'badge' && b.text) {
            renderBlock(b, card, interactive);
            const last = card.lastChild;
            if (last) {
                const inner = last.querySelector('[contenteditable]');
                if (inner) inner.innerText = b.text;
            }
        } else {
            renderBlock(b, card, interactive);
        }
    });
}

function openTemplatePreview(id, event) {
    if (event) event.stopPropagation();
    const t = TEMPLATES_LIBRARY.find(x => x.id === id);
    if (!t) return;

    previewTemplateId = id;
    const metaText = `${(t.cat || 'custom').toUpperCase()} • Live layout preview`;

    const inlinePane = document.getElementById('templates-inline-preview-pane');
    const inlineCanvas = document.getElementById('templates-inline-preview-canvas');
    const inlineTitle = document.getElementById('templates-inline-preview-title');
    const inlineMeta = document.getElementById('templates-inline-preview-meta');
    const grid = document.getElementById('templates-grid');
    if (window.innerWidth >= 1280 && inlinePane && inlineCanvas && inlineTitle && inlineMeta) {
        inlineTitle.textContent = t.name || 'Preview';
        inlineMeta.textContent = metaText;
        renderTemplatePreviewCanvas(t, inlineCanvas);
        inlinePane.classList.remove('hidden');
        inlinePane.classList.add('flex');
        if (grid) {
            grid.classList.remove('xl:grid-cols-4');
            grid.classList.add('xl:grid-cols-2', '2xl:grid-cols-3');
        }
        return;
    }

    const modal = document.getElementById('template-preview-modal');
    const canvas = document.getElementById('template-preview-canvas');
    const title = document.getElementById('template-preview-title');
    const meta = document.getElementById('template-preview-meta');
    if (!modal || !canvas || !title || !meta) return;

    title.textContent = t.name || 'Template Preview';
    meta.textContent = metaText;
    renderTemplatePreviewCanvas(t, canvas);
    modal.classList.remove('hidden');
}

function closeInlineTemplatePreview() {
    const pane = document.getElementById('templates-inline-preview-pane');
    const canvas = document.getElementById('templates-inline-preview-canvas');
    const grid = document.getElementById('templates-grid');
    if (pane) {
        pane.classList.add('hidden');
        pane.classList.remove('flex');
    }
    if (canvas) canvas.innerHTML = '';
    if (grid) {
        grid.classList.remove('xl:grid-cols-2', '2xl:grid-cols-3');
        grid.classList.add('xl:grid-cols-4');
    }
}

function closeTemplatePreview() {
    const modal = document.getElementById('template-preview-modal');
    if (!modal) return;
    modal.classList.add('hidden');
}

function usePreviewTemplate() {
    if (!previewTemplateId) return;
    closeInlineTemplatePreview();
    closeTemplatePreview();
    loadTemplate(previewTemplateId);
}

function renderTemplates(category, layout, query) {
    const grid = document.getElementById('templates-grid');
    if (!grid) return;
    grid.innerHTML = '';

    // Safety check
    if (!TEMPLATES_LIBRARY || !Array.isArray(TEMPLATES_LIBRARY)) {
        grid.innerHTML = '<div class="text-white">Error: Template Library not initialized.</div>';
        return;
    }

    // Update counts
    const count = TEMPLATES_LIBRARY.filter(t => t.cat === category || category === 'all').length;
    const countEl = document.getElementById('count-all');
    if (countEl) countEl.innerText = TEMPLATES_LIBRARY.length;

    const filtered = TEMPLATES_LIBRARY.filter(t => {
        if (!t) return false;
        // 1. Category Match
        let matchCat = category === 'all' || t.cat === category;
        if (category === 'bookmarks') {
            matchCat = BOOKMARKED_TEMPLATES.has(t.id);
        }

        // 2. Search Query Match
        const matchQuery = !query || t.name.toLowerCase().includes(query.toLowerCase());

        // 3. Layout Filter Match
        let matchLayout = true;
        if (layout && layout !== 'all') {
            const n = t.name.toLowerCase();
            if (layout === 'Header') matchLayout = n.includes('header');
            else if (layout === 'Sidebar') matchLayout = n.includes('sidebar') || n.includes('luxury');
            else if (layout === 'Split') matchLayout = n.includes('split') || n.includes('grid') || n.includes('2-1') || n.includes('circle');
            else if (layout === 'Box') matchLayout = n.includes('box');
            else if (layout === 'Visual') matchLayout = n.includes('visual') || n.includes('hero') || n.includes('window') || n.includes('floating') || n.includes('minimal');
            else if (layout === 'Data') matchLayout = n.includes('data') || n.includes('spec') || n.includes('tech');
        }

        return matchCat && matchQuery && matchLayout;
    });

    if (filtered.length === 0) {
        grid.innerHTML = `<div class="col-span-full text-center py-12 opacity-50"><i class="fa-solid fa-ghost text-4xl mb-4"></i><p>No templates found matching your filters.</p></div>`;
        return;
    }

    // Optimize rendering: Limit to first 50 to prevent DOM freeze
    const displayList = filtered.slice(0, 50);

    displayList.forEach(t => {
        if (!t.blocks || !t.theme) return;
        const el = document.createElement('div');
        el.className = 'group relative aspect-video bg-zinc-900/90 rounded-xl overflow-hidden border border-white/10 hover:border-emerald-500/40 transition-all duration-200 cursor-pointer hover:-translate-y-0.5';
        el.onclick = () => loadTemplate(t.id);

        const miniCardHTML = buildTemplatePreviewMarkup(t, 0.25);

        const isBookmarked = BOOKMARKED_TEMPLATES.has(t.id);
        const bookmarkIcon = isBookmarked ? 'fa-solid fa-star text-yellow-400' : 'fa-regular fa-star text-white/50 hover:text-white';

        el.innerHTML = `
            ${miniCardHTML}
             <div class="absolute top-2 left-2 z-20">
                <button onclick="openTemplatePreview('${t.id}', event)" class="w-8 h-8 rounded-lg bg-black/45 hover:bg-black/65 backdrop-blur flex items-center justify-center transition border border-white/10" title="Preview template">
                    <i class="fa-solid fa-expand text-xs text-white/80"></i>
                </button>
             </div>
             <div class="absolute top-2 right-2 z-20">
                <button onclick="toggleBookmark('${t.id}', event)" class="w-8 h-8 rounded-lg bg-black/45 hover:bg-black/65 backdrop-blur flex items-center justify-center transition border border-white/10">
                    <i class="${bookmarkIcon} text-xs"></i>
                </button>
             </div>
             <div class="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition backdrop-blur-sm z-10">
                <span class="text-white font-bold bg-emerald-500 px-3.5 py-1.5 rounded-full text-[11px] shadow-lg transform hover:scale-105 transition">Use Template</span>
            </div>
            <div class="absolute bottom-0 inset-x-0 p-3 bg-gradient-to-t from-black/95 to-transparent pointer-events-none">
                <div class="text-[10px] text-emerald-400/90 font-mono font-bold uppercase tracking-wider mb-0.5">${t.cat || 'Custom'}</div>
                <div class="text-xs text-white font-bold">${t.name}</div>
            </div>
        `;
        grid.appendChild(el);
    });
}

function filterTemplateCategory(cat) {
    // Update active button state
    document.querySelectorAll('.template-cat-btn').forEach(btn => {
        if (btn.dataset.cat === cat) btn.classList.add('active', 'bg-white/10', 'text-white', 'border-white/20');
        else btn.classList.remove('active', 'bg-white/10', 'text-white', 'border-white/20');
    });

    // Trigger main filter
    filterTemplates();
}

function filterTemplates() {
    // Determine current active cat from UI
    const activeBtn = document.querySelector('.template-cat-btn.active');
    const cat = activeBtn ? activeBtn.dataset.cat : 'all';

    // Determine Layout Filter
    const layoutEl = document.getElementById('template-layout-filter');
    const layout = layoutEl ? layoutEl.value : 'all';

    // Determine Query
    const searchEl = document.getElementById('template-search-input');
    const query = searchEl ? searchEl.value : '';

    renderTemplates(cat, layout, query);
}

function loadTemplate(id) {
    const t = TEMPLATES_LIBRARY.find(x => x.id === id);
    if (!t) return;

    saveHistory(); // History Point

    // Clear Selection State
    deselectAll({ target: document.body });

    const card = document.getElementById('product-card');
    card.innerHTML = '';

    // Apply Theme/Palette
    if (t.palette) setPalette(t.palette);
    if (t.theme) {
        updateTheme('bg', t.theme.bg || '#f8fafc');
        updateTheme('text', t.theme.text || '#0f172a');
        if (t.theme.accent) updateTheme('accent', t.theme.accent);
        if (t.theme.font) {
            card.classList.remove('font-inter', 'font-oswald', 'font-playfair', 'font-mono');
            card.classList.add(t.theme.font);
        }
    } else if (!t.palette) {
        // Default reset
        updateTheme('bg', '#f8fafc');
        updateTheme('text', '#0f172a');
        updateTheme('accent', '#3b82f6');
    }

    // Render blocks
    renderTemplateIntoCard(t, card, true);

    toggleTemplatesModal();
}

function randomizeTemplate() {
    saveHistory(); // Auto-save before randomize
    const card = document.getElementById('product-card');
    card.innerHTML = '';

    // Pick random palette
    const palettes = ['modern-blue', 'emerald-city', 'purple-haze', 'sunset', 'mono-dark', 'ocean', 'royal'];
    setPalette(palettes[Math.floor(Math.random() * palettes.length)]);

    // Always start with Header
    renderBlock({ type: 'header', title: 'RANDOMIZED', subtitle: 'Auto-Generated' });

    // 2-4 Random Middle blocks
    const blockTypes = ['text', 'image', 'list', 'grid-2', 'callout', 'divider', 'badge'];
    const count = Math.floor(Math.random() * 3) + 2; // 2 to 4 blocks

    for (let i = 0; i < count; i++) {
        const type = blockTypes[Math.floor(Math.random() * blockTypes.length)];
        // Add some context to random blocks
        let config = { type: type };
        if (type === 'text') config = { type: 'text', title: 'Dynamic Section', content: 'This content was randomly generated to provide a unique layout structure.' };
        if (type === 'list') config = { type: 'list', items: ['Random Point A', 'Random Point B', 'Random Point C'] };
        renderBlock(config);
    }

    // Always end with Footer
    renderBlock({ type: 'footer' });
}

function setPalette(id) {
    const root = document.documentElement;
    let accent, bg, text, surface;

    if (id === 'modern-blue') { accent = '#3b82f6'; bg = '#f8fafc'; text = '#0f172a'; }
    if (id === 'emerald-city') { accent = '#10b981'; bg = '#f0fdf4'; text = '#022c22'; }
    if (id === 'purple-haze') { accent = '#a855f7'; bg = '#faf5ff'; text = '#3b0764'; }
    if (id === 'sunset') { accent = '#f97316'; bg = '#fff7ed'; text = '#431407'; }
    if (id === 'mono-dark') { accent = '#737373'; bg = '#171717'; text = '#e5e5e5'; }
    if (id === 'ocean') { accent = '#06b6d4'; bg = '#ecfeff'; text = '#164e63'; }
    if (id === 'forest') { accent = '#16a34a'; bg = '#f0fdf4'; text = '#14532d'; }
    if (id === 'royal') { accent = '#d97706'; bg = '#1e1b4b'; text = '#ffffff'; }

    updateTheme('accent', accent);
    updateTheme('bg', bg);
    updateTheme('text', text);

    // Update input pickers to reflect change
    /* We skip this for now as it requires ID matching, visual update is sufficient */
}

// ============================================
// MARKDOWN SANITIZER FOR AI OUTPUT
// ============================================

function cleanMarkdownFromBlocks(blocks) {
    // Recursively clean markdown from all string values in blocks
    const cleanText = (text) => {
        if (typeof text !== 'string') return text;

        // Convert **bold** to <strong>bold</strong>
        text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

        // Convert *italic* to <em>italic</em>
        text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');

        // Convert __bold__ to <strong>bold</strong>
        text = text.replace(/__([^_]+)__/g, '<strong>$1</strong>');

        // Convert _italic_ to <em>italic</em>
        text = text.replace(/_([^_]+)_/g, '<em>$1</em>');

        // Remove stray asterisks at start of lines (like "** text")
        text = text.replace(/^\*\*\s*/gm, '');
        text = text.replace(/\s*\*\*$/gm, '');

        // Remove markdown headers (# ## ###)
        text = text.replace(/^#{1,6}\s*/gm, '');

        // Remove markdown bullet points (* or -)
        text = text.replace(/^[\*\-]\s+/gm, '');

        // Clean up any double spaces
        text = text.replace(/\s{2,}/g, ' ');

        return text.trim();
    };

    return blocks.map(block => {
        const cleaned = { ...block };

        // Clean common text fields
        if (cleaned.title) cleaned.title = cleanText(cleaned.title);
        if (cleaned.subtitle) cleaned.subtitle = cleanText(cleaned.subtitle);
        if (cleaned.content) cleaned.content = cleanText(cleaned.content);
        if (cleaned.disclaimer) cleaned.disclaimer = cleanText(cleaned.disclaimer);
        if (cleaned.references) cleaned.references = cleanText(cleaned.references);
        if (cleaned.notice) cleaned.notice = cleanText(cleaned.notice);
        if (cleaned.ref) cleaned.ref = cleanText(cleaned.ref);

        // Clean list items
        if (cleaned.items && Array.isArray(cleaned.items)) {
            cleaned.items = cleaned.items.map(item => cleanText(item));
        }

        return cleaned;
    });
}

async function runMagicAgent(promptText, apiKey, model, clear, autoPage, previousPageNum) {
    // OpenAI API Call
    const systemPrompt = `You are a Layout Agent for a Product Card Builder.
Your goal is to parse the user's raw product text and output a clean JSON array of blocks.

CRITICAL OUTPUT RULES:
1. Return ONLY a raw JSON array. No markdown code blocks.
2. DO NOT use markdown formatting in any string values. NO asterisks (**), NO underscores (_), NO hashtags (#).
3. For bold text, use HTML: <strong>text</strong> or <b>text</b>
4. For emphasis, use HTML: <em>text</em> or <i>text</i>
5. All text should be plain text or simple HTML tags only.

CRITICAL - DOSAGE EXTRACTION AND FORMATTING:
- Find "Available Configuration:" at the END of the product text
- Extract ALL mg values and the mL value
- Format as: "mL, mg1, mg2, mg3" (mL FIRST, then all mg values separated by commas)
- Examples:
  * "10mg / 3mL" → "3mL, 10mg"
  * "5mg / 3mL, 10mg / 3mL" → "3mL, 5mg, 10mg"
  * "20mg / 3mL, 30mg / 3mL, 60mg / 3mL" → "3mL, 20mg, 30mg, 60mg"
- DO NOT make up values - extract from the text

CRITICAL - IMAGE FILENAME:
- The HEADER block must include an "imageName" field
- This should be the product name formatted for file matching
- Format: ProductName (no spaces, use underscores, lowercase ok)
- Examples:
  * "5-Amino-1Q" → "5-Amino-1Q" or "5amino1q"
  * "BPC-157 / TB-500 BLEND" → "BPC_TB" or "bpc157tb500"
  * "GLP-R (Retatrutide)" → "Retatrutide" or "glpr"

LAYOUT RULES:
1. HEADER: 
   - title = COMPOUND NAME from the # header
   - subtitle = FORMATTED dosage (mL first, then mg values)
   - imageName = product name for image matching
2. OVERVIEW: General description goes in first "text" block after header.
3. MECHANISM: If "Mechanism of Action" is present, create a SECOND "text" block with title "Mechanism". This is CRITICAL.
4. BENEFITS/OBSERVATIONS: Use LIST type. Format items as "<strong>Title:</strong> Description"
5. REFERENCES: Clinical citations go in FOOTER "references" field.

Block Types:
1. HEADER: { "type": "header", "title": "BPC-157", "subtitle": "3mL, 5mg, 10mg", "imageName": "bpc157" }
2. TEXT: { "type": "text", "title": "Section Title", "content": "Plain text or HTML content" }
3. LIST: { "type": "list", "items": ["<strong>Bold Title:</strong> Description text"] }
4. FOOTER: { "type": "footer", "disclaimer": "Legal text", "references": "Citations" }

Return ONLY the JSON array.`;


    const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
            model: model,
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: promptText }
            ],
            temperature: 0.2
        })
    });

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);

    let content = data.choices[0].message.content;
    content = content.replace(/```json/g, '').replace(/```/g, '').trim();

    // Parse JSON and clean any remaining markdown
    let blocks = JSON.parse(content);
    blocks = cleanMarkdownFromBlocks(blocks);

    // FIX 2: DOSAGE EXTRACTION - Handle both inline and table formats
    let dosage = null;

    // Try inline format first: "**Available Configuration:** 10mg / 3mL"
    const inlineMatch = promptText.match(/\*\*Available Configuration[s]?:\*\*\s*([^\n]+)/i)
        || promptText.match(/Available Configuration[s]?:\s*([^\n|]+)/i);

    if (inlineMatch) {
        dosage = inlineMatch[1].trim().replace(/\*\*/g, '');

        // Check if we captured the table header instead of actual dosage
        if (dosage === '' || dosage.includes('Configuration') || dosage.includes('Volume') || dosage === '|') {
            dosage = null; // Will fall through to table parsing
        }
    }

    // If inline failed, try markdown table format:
    // | Configuration | Volume |
    // |---|---|
    // | BPC-157 5mg + TB-500 5mg | 3mL |
    if (!dosage) {
        const tableDataMatch = promptText.match(/\|\s*([^|\n]+\d+mg[^|\n]*)\s*\|\s*(\d+mL)\s*\|/i);
        if (tableDataMatch) {
            const config = tableDataMatch[1].trim();
            const volume = tableDataMatch[2].trim();
            dosage = volume + ', ' + config;
            console.log('[MagicPaste] Extracted from table:', dosage);
        }
    }

    // Format dosage: mL first, then mg values
    if (dosage && (dosage.includes('/') || dosage.includes(','))) {
        const mgMatches = dosage.match(/(\d+(?:\.\d+)?mg)/gi) || [];
        const mlMatch = dosage.match(/(\d+(?:\.\d+)?mL)/i);
        if (mgMatches.length > 0 && mlMatch) {
            dosage = mlMatch[1] + ', ' + mgMatches.join(', ');
        }
    }

    // Apply to header block
    const headerBlockForDosage = blocks.find(b => b.type === 'header');
    if (headerBlockForDosage && dosage) {
        console.log(`[MagicPaste] Forcing dosage to: ${dosage}`);
        headerBlockForDosage.subtitle = dosage;
    }


    // --- RENDERING / UPDATING ---
    if (clear) {
        const card = document.getElementById('product-card');
        if (card) card.innerHTML = '';
        blocks.forEach(block => renderBlock(block));
    } else {
        blocks.forEach(block => updateBlock(block));
    }

    // Get header block for subsequent operations
    const headerBlock = blocks.find(b => b.type === 'header');

    // FIX 3: FORCE SUBTITLE UPDATE DIRECTLY ON DOM
    // Use the dosage we already extracted, or fall back to headerBlock.subtitle
    let finalDosage = dosage || (headerBlock && headerBlock.subtitle);

    // CRITICAL SAFETY CHECK: If dosage is huge, it's NOT a dosage. It's likely the AI put the overview here.
    if (finalDosage && finalDosage.length > 50) {
        console.warn('[MagicPaste] Aborting force dosage update - text is too long (likely overview):', finalDosage.substring(0, 50) + '...');
        finalDosage = null;
    }

    const card = document.getElementById('product-card');
    if (card && finalDosage) {
        console.log('[MagicPaste] FORCING dosage update to:', finalDosage);

        // Find ALL elements that contain dosage info and update them
        const allEditables = Array.from(card.querySelectorAll('[contenteditable="true"]'));
        let updatedCount = 0;

        // Extract just the mL value for VIAL badge
        const mlOnlyMatch = finalDosage.match(/(\d+(?:\.\d+)?mL)/i);
        const mlValue = mlOnlyMatch ? mlOnlyMatch[1].toUpperCase() : '3ML';

        allEditables.forEach(el => {
            const text = (el.innerText || '').toUpperCase();
            // Check if element contains dosage-like content (case-insensitive)
            if (text.includes('ML') || text.includes('MG') || text.includes('CONFIGURATION') || text.includes('VIAL')) {
                // Don't update elements that are titles/headers (large text)
                const isHeader = el.classList.contains('text-5xl') ||
                    el.classList.contains('text-6xl') ||
                    el.classList.contains('text-7xl') ||
                    el.tagName === 'H1';
                if (!isHeader) {
                    // SKIP VIAL BADGES - keep them static/default since they are already correct
                    // But ensure "VIAL 3ML" format and prevent wrapping
                    if (text.includes('VIAL')) {
                        el.innerText = 'VIAL 3ML';
                        if (!el.classList.contains('whitespace-nowrap')) {
                            el.classList.add('whitespace-nowrap');
                        }
                    } else {
                        el.innerText = finalDosage;
                        updatedCount++;
                    }
                }
            }
        });

        console.log('[MagicPaste] Updated', updatedCount, 'dosage elements');
    }

    // Auto-set filename
    if (headerBlock && headerBlock.title) {
        const filename = headerBlock.title.replace(/[^a-z0-9]/gi, '-').replace(/-+/g, '-');
        const filenameInput = document.getElementById('filename-input');
        if (filenameInput) filenameInput.value = filename;
    }

    // FIX 4: Auto-match Image with improved matching
    if (headerBlock && headerBlock.title && mediaLibrary.length > 0) {
        const productTitle = headerBlock.title;
        // Use AI-provided imageName if available, otherwise use title
        const searchTerms = [
            headerBlock.imageName,
            productTitle,
            // Also try key parts of compound names
            productTitle.split('/')[0].trim(),
            productTitle.split('(')[0].trim(),
            productTitle.replace(/blend/gi, '').trim()
        ].filter(Boolean).map(s => s.toLowerCase().replace(/[^a-z0-9]/g, ''));

        console.log('[MagicPaste] Image search terms:', searchTerms, 'in', mediaLibrary.length, 'images');

        // Try multiple matching strategies
        let match = null;

        for (const searchTerm of searchTerms) {
            if (match) break;
            match = mediaLibrary.find(img => {
                // Get base name without extension and strip mg/mL suffixes
                let imgName = img.name.toLowerCase()
                    .replace(/\.(png|jpg|jpeg|gif|webp)$/i, '')  // Remove extension
                    .replace(/_?\d+m[gl]/gi, '')                 // Remove _10mg, _5ml etc
                    .replace(/[^a-z0-9]/g, '');                  // Remove special chars

                // Also try the original cleaned name
                const imgNameFull = img.name.toLowerCase().replace(/[^a-z0-9]/g, '');

                const isMatch = imgName.includes(searchTerm) ||
                    searchTerm.includes(imgName) ||
                    imgNameFull.includes(searchTerm) ||
                    searchTerm.includes(imgNameFull);

                if (isMatch) console.log('[MagicPaste] Found match:', img.name, 'for term:', searchTerm);
                return isMatch;
            });
        }
        if (match) {
            // Try multiple selectors to find the main image
            const card = document.getElementById('product-card');
            let mainImg = document.getElementById('main-product-img');
            if (!mainImg) mainImg = card?.querySelector('.group\\/img img');
            if (!mainImg) mainImg = card?.querySelector('[onclick*="triggerUpload"] img');
            if (!mainImg) mainImg = card?.querySelector('img[src*="placehold"]');
            if (!mainImg) mainImg = card?.querySelector('img');

            console.log('[MagicPaste] Image element found:', mainImg ? 'YES' : 'NO', mainImg?.src?.substring(0, 50) + '...');

            if (mainImg) {
                mainImg.src = match.url;
                console.log('[MagicPaste] Applied image:', match.name);

                // Apply Image Shape
                const shapeSelect = document.getElementById('magic-img-shape');
                const shape = shapeSelect ? shapeSelect.value : 'square';

                // Reset basic styles to allow override
                mainImg.style.aspectRatio = '';
                mainImg.style.borderRadius = '';

                // Ensure object-cover so it fills the shape
                if (!mainImg.classList.contains('object-cover')) mainImg.classList.add('object-cover');

                if (shape === 'portrait') {
                    mainImg.style.aspectRatio = '3/4';
                } else if (shape === 'landscape') {
                    mainImg.style.aspectRatio = '4/3';
                } else if (shape === 'circle') {
                    mainImg.style.aspectRatio = '1/1';
                    mainImg.style.borderRadius = '9999px';
                } else if (shape === 'square') {
                    mainImg.style.aspectRatio = '1/1';
                }

                if (mainImg.parentElement && !mainImg.parentElement.querySelector('img')) {
                    mainImg.parentElement.style.backgroundImage = `url(${match.url})`;
                }
                console.log('[MagicPaste] Auto-applied local image:', match.name, 'Shape:', shape);
            }
        }
    }

    // Auto-Increment Page Number
    if (autoPage && previousPageNum > 0) {
        const card = document.getElementById('product-card');
        let targetPageEl = null;

        // Strategy 1: "PAGE" label sibling
        const pageLabel = Array.from(card.querySelectorAll('span, div')).find(el => el.innerText.trim().toUpperCase() === 'PAGE');
        if (pageLabel && pageLabel.nextElementSibling) targetPageEl = pageLabel.nextElementSibling;

        // Strategy 2: Footer number fallback
        if (!targetPageEl && card.lastChild) {
            const footer = card.lastChild;
            targetPageEl = Array.from(footer.querySelectorAll('[contenteditable]')).find(el => !isNaN(parseInt(el.innerText)) && el.innerText.trim().length < 4);
        }

        if (targetPageEl) {
            targetPageEl.innerText = previousPageNum;
            console.log('[MagicPaste] Incremented Page Number to:', previousPageNum);
        }
    }
}

// Toggle starting page number input visibility
function togglePageStartInput() {
    const checkbox = document.getElementById('auto-page-num');
    const container = document.getElementById('page-start-container');
    if (checkbox && container) {
        if (checkbox.checked) {
            container.classList.remove('hidden');
        } else {
            container.classList.add('hidden');
        }
    }
}

// ============================================
// BATCH PIPELINE VISUAL PROCESSOR
// ============================================

let batchCancelled = false;

function showBatchProgress(items) {
    const modal = document.getElementById('batch-progress-modal');
    const grid = document.getElementById('batch-items-grid');
    if (!modal || !grid) return;

    // Reset state
    batchCancelled = false;
    grid.innerHTML = '';

    // Create item cards
    items.forEach((item, index) => {
        // Extract product name from text (first line or # header)
        let productName = 'Product ' + (index + 1);
        const lines = item.trim().split('\n');
        if (lines[0]) {
            productName = lines[0].replace(/^#\s*/, '').substring(0, 30);
            if (productName.length === 30) productName += '...';
        }

        const card = document.createElement('div');
        card.id = `batch-item-${index}`;
        card.className = 'batch-item relative bg-zinc-900 border border-zinc-800 rounded-xl p-4 transition-all duration-300';
        card.innerHTML = `
            <div class="flex items-start justify-between mb-3">
                <div class="flex items-center gap-2">
                    <span class="text-xs text-zinc-600 font-mono">#${index + 1}</span>
                    <div id="batch-item-status-${index}" class="w-2 h-2 rounded-full bg-zinc-700"></div>
                </div>
                <div id="batch-item-icon-${index}" class="text-zinc-700">
                    <i class="fa-solid fa-clock text-xs"></i>
                </div>
            </div>
            <h4 class="text-white font-bold text-sm truncate mb-2">${productName}</h4>
            <p id="batch-item-action-${index}" class="text-zinc-600 text-[10px] uppercase tracking-wider">Pending</p>
            <div id="batch-item-image-${index}" class="mt-3 h-16 bg-zinc-800/50 rounded-lg flex items-center justify-center overflow-hidden">
                <i class="fa-solid fa-image text-zinc-700 text-lg"></i>
            </div>
        `;
        grid.appendChild(card);
    });

    // Update totals
    document.getElementById('batch-total-count').textContent = items.length;
    document.getElementById('batch-completed-count').textContent = '0';
    document.getElementById('batch-progress-percent').textContent = '0%';
    document.getElementById('batch-progress-bar').style.width = '0%';
    document.getElementById('batch-status-text').textContent = 'Starting batch processing...';

    // Show modal
    modal.classList.remove('hidden');
}

function updateBatchItem(index, status, action, imageUrl = null) {
    const card = document.getElementById(`batch-item-${index}`);
    const statusDot = document.getElementById(`batch-item-status-${index}`);
    const icon = document.getElementById(`batch-item-icon-${index}`);
    const actionText = document.getElementById(`batch-item-action-${index}`);
    const imageContainer = document.getElementById(`batch-item-image-${index}`);

    if (!card) return;

    // Reset classes
    card.classList.remove('border-blue-500', 'border-emerald-500', 'border-red-500', 'bg-blue-500/5', 'bg-emerald-500/5', 'bg-red-500/5');
    statusDot.classList.remove('bg-blue-500', 'bg-emerald-500', 'bg-red-500', 'bg-yellow-500', 'animate-pulse');

    if (status === 'processing') {
        card.classList.add('border-blue-500', 'bg-blue-500/5');
        statusDot.classList.add('bg-blue-500', 'animate-pulse');
        icon.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin text-blue-400"></i>';
    } else if (status === 'exporting') {
        card.classList.add('border-yellow-500', 'bg-yellow-500/5');
        statusDot.classList.add('bg-yellow-500', 'animate-pulse');
        icon.innerHTML = '<i class="fa-solid fa-download text-yellow-400"></i>';
    } else if (status === 'complete') {
        card.classList.add('border-emerald-500', 'bg-emerald-500/5');
        statusDot.classList.add('bg-emerald-500');
        icon.innerHTML = '<i class="fa-solid fa-check text-emerald-400"></i>';
    } else if (status === 'error') {
        card.classList.add('border-red-500', 'bg-red-500/5');
        statusDot.classList.add('bg-red-500');
        icon.innerHTML = '<i class="fa-solid fa-xmark text-red-400"></i>';
    }

    actionText.textContent = action;

    // Show matched image if available
    if (imageUrl && imageContainer) {
        imageContainer.innerHTML = `<img src="${imageUrl}" class="w-full h-full object-contain" alt="Product">`;
    }
}

function updateBatchProgress(completed, total, statusText) {
    const percent = Math.round((completed / total) * 100);
    document.getElementById('batch-completed-count').textContent = completed;
    document.getElementById('batch-progress-percent').textContent = percent + '%';
    document.getElementById('batch-progress-bar').style.width = percent + '%';
    document.getElementById('batch-status-text').textContent = statusText;
}

function hideBatchProgress() {
    const modal = document.getElementById('batch-progress-modal');
    if (modal) modal.classList.add('hidden');
}

function cancelBatchProcessing() {
    batchCancelled = true;
    document.getElementById('batch-status-text').textContent = 'Cancelling...';
}

async function processMagicPaste() {
    const inputVal = document.getElementById('magic-input');
    const keyVal = document.getElementById('llm-key');
    const modelVal = document.getElementById('llm-model');
    const clearCheck = document.getElementById('clear-card');
    const btn = document.getElementById('btn-process');

    if (!inputVal || !keyVal) return;

    const text = inputVal.value;
    const apiKey = keyVal.value;
    const model = (modelVal && modelVal.value) ? modelVal.value : 'gpt-4o';
    const clear = clearCheck ? clearCheck.checked : false;
    const autoPage = document.getElementById('auto-page-num') ? document.getElementById('auto-page-num').checked : false;
    const batchMode = document.getElementById('batch-mode-toggle') ? document.getElementById('batch-mode-toggle').checked : false;

    // Get starting page number from user input (subtract 1 since we increment before first use)
    let previousPageNum = 0;
    if (autoPage) {
        const pageStartInput = document.getElementById('page-start-num');
        if (pageStartInput && pageStartInput.value) {
            previousPageNum = parseInt(pageStartInput.value) - 1; // Subtract 1 because we increment before using
            if (isNaN(previousPageNum) || previousPageNum < 0) previousPageNum = 0;
        }
    }

    if (!text.trim() || !apiKey.trim()) {
        alert('Please enter text and an API Key.');
        return;
    }

    // Save key
    localStorage.setItem('dailyrx_openai_key', apiKey);

    // UI Loading State
    const originalBtn = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Processing...';
    btn.disabled = true;

    try {
        let prompts = [];

        if (batchMode) {
            // Count potential splitting methods
            // Normalize newlines first
            const normalizedText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

            // Regex for headers: Start of line, optional whitespace, #, space, text
            // Handles "  # Product" as well as "# Product"
            const h1HeaderMatches = normalizedText.match(/^\s*#\s+.+/gm) || [];

            // Regex for separators: start of line, optional whitespace, 3+ dashes/equals, optional whitespace, end of line
            // Matches: ---, ===, ----------------, ============
            const separatorRegex = /^\s*[-=_]{3,}\s*$/gm;
            const separatorMatches = normalizedText.match(separatorRegex) || [];

            console.log(`[Batch] Found ${h1HeaderMatches.length} H1 headers, ${separatorMatches.length} separators`);

            // PRIORITY: Use H1 headers if we have multiple (more reliable for product lists)
            if (h1HeaderMatches.length >= 2) {
                // Split by H1 headers (# Product Name)
                // Use capture group in split to keep the delimiter if needed, but here we just split
                // The lookahead (?=^\s*#\s+) keeps the # in the following string
                // We use 'm' flag in regex construction for multiline matching in split if supported, 
                // but String.split doesn't support flags directly in all envs. 
                // However, the regex literal /(?=...)/m works.
                prompts = normalizedText.split(/(?=^\s*#\s+)/m).filter(p => p.trim());
                console.log(`[Batch] Using H1 header splitting: ${prompts.length} products found`);
            } else if (separatorMatches.length >= 1) {
                // Fallback to explicit --- or === separators
                prompts = normalizedText.split(separatorRegex).filter(p => p.trim());
                console.log(`[Batch] Using separator splitting: ${prompts.length} products found`);
            } else {
                // No splitting pattern found
                // Check if we should try implicit splitting? (Risky)
                // For now, assume single item if no separators found.
                prompts = [text];
                console.warn('[Batch] No separators found. Processing as SINGLE item.');
            }

            // Filter out empty entries
            prompts = prompts.filter(p => p.trim().length > 0);
        } else {
            prompts = [text];
        }

        // BATCH MODE WITH VISUAL PROGRESS
        if (batchMode && prompts.length > 1) {
            console.log(`[Batch Mode] Found ${prompts.length} products.`);

            // Close magic paste modal and show progress
            toggleMagicPaste();
            showBatchProgress(prompts);

            let currentPage = previousPageNum;
            let completedCount = 0;
            let errorCount = 0;

            // CAPTURE current template state before batch processing
            const currentCard = document.getElementById('product-card');
            const templateSnapshot = currentCard ? currentCard.innerHTML : null;
            console.log('[Batch] Captured current template for reuse');

            for (let i = 0; i < prompts.length; i++) {
                // Check for cancellation
                if (batchCancelled) {
                    updateBatchProgress(completedCount, prompts.length, 'Cancelled by user');
                    break;
                }

                const pText = prompts[i].trim();
                if (!pText) continue;

                try {
                    // Update UI: Processing
                    updateBatchItem(i, 'processing', 'Generating card...');
                    updateBatchProgress(completedCount, prompts.length, `Processing ${i + 1} of ${prompts.length}...`);

                    if (autoPage) currentPage++;

                    // FIX 1: RESET TEMPLATE - Restore the captured template before each batch item
                    // This prevents data bleeding from previous cards and uses YOUR selected template
                    if (templateSnapshot) {
                        console.log(`[Batch] Resetting to your template for item ${i + 1}...`);
                        const card = document.getElementById('product-card');
                        card.innerHTML = templateSnapshot;

                        // FIX: Do NOT aggressively clear content. Overwriting is safer and prevents empty boxes if AI skips a section.
                        // The updateBlock logic will find and replace the text content based on headers/structure.
                    }

                    // Run the AI agent
                    await runMagicAgent(pText, apiKey, model, clear, autoPage, currentPage);

                    // Wait for render
                    await new Promise(r => setTimeout(r, 1500));

                    // Check if image was matched
                    const mainImg = document.getElementById('main-product-img') || document.querySelector('.group\\/img img');
                    const matchedImgUrl = mainImg && !mainImg.src.includes('placehold') ? mainImg.src : null;

                    // Update UI: Exporting
                    updateBatchItem(i, 'exporting', 'Exporting PNG...', matchedImgUrl);

                    // Export
                    console.log(`[Batch] Exporting card ${i + 1}...`);
                    await savePNG();

                    // Wait for download (Increased to 2000ms to ensure file system catch-up)
                    await new Promise(r => setTimeout(r, 2000));

                    // Update UI: Complete
                    completedCount++;
                    updateBatchItem(i, 'complete', 'Exported ✓', matchedImgUrl);
                    updateBatchProgress(completedCount, prompts.length, `Completed ${completedCount} of ${prompts.length}`);

                } catch (itemError) {
                    console.error(`[Batch] Error processing item ${i + 1}:`, itemError);
                    errorCount++;
                    updateBatchItem(i, 'error', 'Failed: ' + itemError.message.substring(0, 20));
                    // Continue to next item instead of stopping
                }
            }

            // Final status
            if (batchCancelled) {
                updateBatchProgress(completedCount, prompts.length, `Cancelled. ${completedCount} completed, ${errorCount} errors.`);
            } else {
                updateBatchProgress(completedCount, prompts.length, `All done! ${completedCount} exported, ${errorCount} errors.`);
            }

            // Auto-hide after 3 seconds
            setTimeout(() => {
                if (!batchCancelled) {
                    hideBatchProgress();
                }
            }, 3000);

        } else {
            // SINGLE MODE (no visual progress needed)
            const pageToUse = autoPage ? previousPageNum + 1 : 0;
            await runMagicAgent(text, apiKey, model, clear, autoPage, pageToUse);
            toggleMagicPaste();
        }

        inputVal.value = '';

    } catch (err) {
        alert('Error: ' + err.message);
        console.error(err);
    } finally {
        btn.innerHTML = originalBtn;
        btn.disabled = false;
    }
}

function updateBlock(data) {
    const card = document.getElementById('product-card');
    if (!card) return;
    const children = Array.from(card.children);

    const safeSet = (el, html) => { if (el) el.innerHTML = html; };

    // --- HELPER: recursive search for specific content patterns ---
    const findByText = (root, text) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null, false);
        while (walker.nextNode()) {
            if (walker.currentNode.innerText && walker.currentNode.innerText.includes(text)) return walker.currentNode;
        }
        return null;
    };

    if (data.type === 'header') {
        const bigText = card.querySelector('.text-5xl') || card.querySelector('.text-6xl') || card.querySelector('.text-7xl');

        // ROBUST SUBTITLE FINDER - try multiple strategies
        let sub = card.querySelector('.compound-subtitle');
        if (!sub) sub = card.querySelector('[class*="font-mono"][class*="opacity-"]');
        if (!sub) sub = card.querySelector('p.font-mono');
        if (!sub) sub = card.querySelector('.text-sm.opacity-50');
        if (!sub) sub = card.querySelector('.text-base.opacity-60');
        if (!sub) {
            // Look for p tags with dosage-like content (contains "mL" or "mg")
            const allP = Array.from(card.querySelectorAll('p[contenteditable]'));
            sub = allP.find(p => p.innerText.includes('mL') || p.innerText.includes('mg'));
        }
        if (!sub) {
            // Final fallback: any element right after the big title that looks like a subtitle
            if (bigText && bigText.parentElement) {
                const siblings = Array.from(bigText.parentElement.children);
                const titleIdx = siblings.indexOf(bigText);
                if (titleIdx >= 0 && siblings[titleIdx + 1]) {
                    const nextEl = siblings[titleIdx + 1];
                    // Only treat as subtitle if it's short!
                    if ((nextEl.tagName === 'P' || nextEl.tagName === 'DIV') && nextEl.innerText.length < 150) {
                        sub = nextEl;
                    }
                }
            }
        }

        if (bigText && data.title) {
            safeSet(bigText, data.title);
            // If it's a "Reta" style card, maybe update the overlay title too if it exists
            const potentialOverlay = card.querySelector('.text-6xl.font-black.text-white');
            if (potentialOverlay) safeSet(potentialOverlay, data.title);
        }
        if (sub && data.subtitle) {
            // SAFEGUARD: Ignore subtitle if it's erroneously long (likely a description)
            if (data.subtitle.length < 100) {
                console.log('[updateBlock] Updating subtitle to:', data.subtitle);
                safeSet(sub, data.subtitle);
            } else {
                console.warn('[updateBlock] Redirecting usage of excessively long subtitle to Overview text:', data.subtitle.substring(0, 50) + '...');
                // RESCUE: If the AI put the description here, let's put it where it belongs!
                updateBlock({
                    type: 'text',
                    title: 'Overview',
                    content: data.subtitle
                });
            }
        }
    }
    else if (data.type === 'text') {
        // --- PRECISION MODE: Check for data-block-type tags first ---
        let targetP = null;
        let targetTitle = null;

        // 1. MECHANISM Check
        if (data.title && (data.title.toLowerCase().includes('mechanism') || data.title.toLowerCase().includes('mechanistic'))) {
            targetP = card.querySelector('[data-block-type="mechanism"]');
            if (targetP) console.log('[updateBlock] Precision Match: Found mechanism slot');
        }

        // 2. OVERVIEW Check
        if (!targetP && data.title && (data.title.toLowerCase().includes('overview') || data.title.toLowerCase().includes('description'))) {
            targetP = card.querySelector('[data-block-type="overview"]');
            if (targetP) console.log('[updateBlock] Precision Match: Found overview slot');
        }

        if (targetP) {
            // We found it using tags! Skip the rest.
        } else {
            // --- FALLBACK HEURISTICS (Old Logic) ---
            // Only run this if we didn't find specific tags

            // Try to finding specific section headers to match content
            // IMPROVED: Search ALL elements for the label, not just headers. 
            // We look for elements with no children (leaf nodes) to find the labels themselves.
            const allElements = Array.from(card.querySelectorAll('*'));
            const overviewHeader = allElements.find(el =>
                el.children.length === 0 &&
                el.innerText &&
                (el.innerText.toLowerCase().includes('overview') || el.innerText.toLowerCase().includes('description'))
            );

            if (overviewHeader) {
                // Assume the P tag following it or inside its container is the body
                // Strategy 1: Look for sibling P
                let next = overviewHeader.nextElementSibling;
                while (next && next.tagName !== 'P' && next.tagName !== 'DIV') {
                    next = next.nextElementSibling;
                }
                if (next && next.tagName === 'P') targetP = next;

                // Strategy 2: Look for P in parent container
                if (!targetP) {
                    const parent = overviewHeader.parentElement;
                    if (parent) {
                        targetP = parent.querySelector('p:not(.font-bold)'); // Avoid selecting the header itself if it's a P
                    }
                }
                targetTitle = overviewHeader;
            } else {
                // Fallback: look for the first substantial paragraph
                // BUT ensure it's NOT the subtitle
                // FIX: Include DIVs that are editable (often used in complex layouts)
                const paragraphs = Array.from(card.querySelectorAll('p, div[contenteditable="true"]'));

                // Find the big title to identify siblings to avoid
                // ROBUST TITLE FINDER: Include H1 and various text sizes to catch custom templates
                const bigText = card.querySelector('h1') ||
                    card.querySelector('.text-7xl') ||
                    card.querySelector('.text-6xl') ||
                    card.querySelector('.text-5xl') ||
                    card.querySelector('.text-4xl') ||
                    card.querySelector('[class*="font-black"]');

                targetP = paragraphs.find(p => {
                    // Criteria for being the MAIN text body:
                    const isLongEnough = p.innerText.length > 20;
                    // FIX: Also accept EMPTY paragraphs if we are looking for a slot to fill!
                    const isEmpty = p.innerText.trim().length === 0 || p.innerText === ' ' || p.innerText === '&nbsp;';

                    const isNotFooter = !p.closest('.footer') && !p.closest('.mt-auto');
                    const isNotSubtitleClass = !p.classList.contains('compound-subtitle');

                    // Exclude if it looks like dosage info
                    const isNotDosage = !p.innerText.includes('mL') && !p.innerText.includes('VIAL') && !p.innerText.toLowerCase().includes('configuration');

                    // Exclude if it's the immediate sibling of the main title (likely subtitle)
                    let isNotTitleSibling = true;
                    if (bigText && bigText.parentElement === p.parentElement) {
                        const siblings = Array.from(bigText.parentElement.children);
                        const titleIdx = siblings.indexOf(bigText);
                        const pIdx = siblings.indexOf(p);
                        if (pIdx === titleIdx + 1) isNotTitleSibling = false;
                    }

                    // If this is the "Overview" block, prioritize the known text class
                    if (data.title && data.title.toLowerCase().includes('overview')) {
                        if (p.className.includes('text-[11px]')) return true;
                    }

                    // Prevent Overview from stealing Mechanism's spot
                    const isMechanismVideo = (p.closest('.bg-white\\/5') || p.closest('.border-white\\/5')) && !p.closest('.footer');
                    const hasMechanismText = p.innerText.includes('Mechanistic') || p.innerText.includes('Mechanism');

                    // For other blocks, continue to standard check
                    return (isLongEnough || isEmpty) && isNotFooter && isNotSubtitleClass && isNotDosage && isNotTitleSibling && !isMechanismVideo && !hasMechanismText;
                });

                // SPECIAL HANDLING FOR MECHANISM:
                // Since .find() is greedy, we must manually prioritize the Custom Bar check 
                // BEFORE accepting generic empty slots for the Mechanism block.
                if (data.title && (data.title.toLowerCase().includes('mechanism') || data.title.toLowerCase().includes('mechanistic'))) {
                    console.log('[updateBlock] Hunting specifically for Mechanism slot...');
                    // 1. Explicitly hunt for the Custom Glass Bar (bg-white/5, etc)
                    // This is the most distinct visual feature of the Mechanism box
                    const customBarTarget = paragraphs.find(p => {
                        const parent = p.parentElement;
                        const grandParent = parent ? parent.parentElement : null;

                        // Check element, parent, or grandparent for "glass" styling
                        const hasGlassStyle = (el) => el && (
                            el.className.includes('bg-white/5') ||
                            el.className.includes('backdrop-blur') ||
                            el.className.includes('border-white/5')
                        );

                        return hasGlassStyle(p) || hasGlassStyle(parent) || hasGlassStyle(grandParent);
                    });

                    if (customBarTarget) {
                        targetP = customBarTarget;
                        console.log('[updateBlock] Found glass mechanism slot');
                    } else {
                        // 2. Fallback: Look for a header that explicitly says "Mechanism" or "Mechanistic"
                        // and get the paragraph immediately following it.
                        const mechHeader = Array.from(card.querySelectorAll('*')).find(el =>
                            el.innerText &&
                            (el.innerText.toLowerCase().includes('mechanism') || el.innerText.toLowerCase().includes('mechanistic')) &&
                            el.children.length === 0 // Leaf node
                        );

                        if (mechHeader) {
                            // Find the nearest paragraph sibling/cousin
                            let next = mechHeader.nextElementSibling;
                            if (next && next.tagName === 'P') {
                                targetP = next;
                                console.log('[updateBlock] Found mechanism via header label');
                            } else if (mechHeader.parentElement) {
                                // Try sibling of parent (common in grid layouts)
                                const parentNext = mechHeader.parentElement.nextElementSibling;
                                if (parentNext && parentNext.tagName === 'P') targetP = parentNext;
                                else targetP = mechHeader.parentElement.querySelector('p');
                            }
                        }
                    }

                    // 3. Final Fallback: If we STILL don't have it, don't just grab the first empty slot (that's Overview).
                    // Grab the SECOND paragraph in the main list.
                    if (!targetP) {
                        // Filter paragraphs to plausible content bodies
                        const bodies = paragraphs.filter(p => !p.classList.contains('text-sm') && !p.closest('.footer'));
                        if (bodies.length >= 2) {
                            targetP = bodies[1]; // The second one
                            console.log('[updateBlock] Fallback: Using 2nd paragraph for Mechanism');
                        }
                    }
                }
            }

            if (targetP && data.content) {
                console.log('Updating target element:', targetP, 'with content:', data.content.substring(0, 20) + '...');
                safeSet(targetP, data.content);
            }
            if (targetTitle && data.title) safeSet(targetTitle, data.title);

            // If we really couldn't find a place, and we have significant content, append a text block
            // If no target matches, we simply skip updating to avoid appending unwanted content at the bottom.
            // This fixes the issue where "extra" text gets dumped at the end of the card.
            if (!targetP && !targetTitle && data.content) {
                console.log('Skipping text update: No matching section found for', data.title);
            }
        }
    }
else if (data.type === 'list') {
    // Look for "Observations", "Benefits", "Features", "Capabilities" headers
    const headers = Array.from(card.querySelectorAll('h4, h3, h2, .font-bold'));
    const listHeader = headers.find(h =>
        h.innerText.toLowerCase().includes('observation') ||
        h.innerText.toLowerCase().includes('benefit') ||
        h.innerText.toLowerCase().includes('feature') ||
        h.innerText.toLowerCase().includes('capabilities') ||
        h.innerText.toLowerCase().includes('research')
    );

    let targetUl = null;
    let targetGrid = null;
    let isDivList = false;

    if (listHeader) {
        const parent = listHeader.closest('div');
        targetUl = parent.querySelector('ul');
        targetGrid = parent.querySelector('.grid');

        // Fallback for Div-based lists (like in Split Daily Classic) or Grid based lists without explicit UL
        if (!targetUl && !targetGrid) {
            // Look for a sibling div that has children
            const siblings = Array.from(parent.children);
            const headerIndex = siblings.indexOf(listHeader);
            // Look forward from header
            for (let i = headerIndex + 1; i < siblings.length; i++) {
                const sib = siblings[i];
                // Flexible check to skip Disclaimer/Info banners (usually contain 'mechanistic', 'research', 'disclaimer')
                const sibText = sib.innerText.toLowerCase();
                if (sib.tagName === 'DIV' && sib.children.length > 0 &&
                    !sibText.includes('mechanistic') &&
                    !sibText.includes('disclaimer') &&
                    !sibText.includes('research use only')) {

                    // Check if it's a grid
                    if (sib.classList.contains('grid')) {
                        targetGrid = sib;
                    } else {
                        targetUl = sib;
                        isDivList = true;
                    }
                    break;
                }
            }
        }

        // FALLBACK 2: If header is wrapped in a row (e.g. flex justify-between), the grid might be a sibling of the PARENT
        if (!targetUl && !targetGrid && parent.parentElement) {
            let nextNode = parent.nextElementSibling;
            let attempts = 0;
            while (nextNode && attempts < 3) {
                // Check for Grid
                if (nextNode.classList.contains('grid')) {
                    targetGrid = nextNode;
                    break;
                }
                // Check for UL
                if (nextNode.tagName === 'UL') {
                    targetUl = nextNode;
                    break;
                }
                nextNode = nextNode.nextElementSibling;
                attempts++;
            }
        }

        // Handle GRID based lists (Research Capabilities)
        if (targetGrid && data.items) {
            const items = Array.from(targetGrid.children);
            data.items.forEach((itemText, i) => {
                if (i < items.length) {
                    const cardItem = items[i];
                    // Parse "Title: Description" if available
                    let title = 'Feature';
                    let desc = itemText;

                    // Heuristic: check for colon
                    if (itemText.includes(':')) {
                        const parts = itemText.split(':');
                        title = parts[0].replace(/\*\*/g, '').trim(); // Remove markdown bold
                        desc = parts.slice(1).join(':').trim();
                    } else {
                        // If no colon, use strict length heuristic? 
                        // Or just put everything in desc and leave title as is?
                        // Let's keep existing title if input doesn't specify one
                        const existingTitle = cardItem.querySelector('h4, .font-bold');
                        if (existingTitle) title = existingTitle.innerText;
                    }

                    const titleEl = cardItem.querySelector('h4') || cardItem.querySelector('.font-bold');
                    const descEl = cardItem.querySelector('p');

                    if (titleEl) safeSet(titleEl, title);
                    if (descEl) safeSet(descEl, desc);
                }
            });
        }
        // Handle UL or Div-based lists
        else if (targetUl && data.items) {
            // Rebuild list items preserving classes
            const existingItem = targetUl.firstElementChild;

            // Default classes if we can't find an existing item
            let containerClass = isDivList ? 'flex items-center gap-3 p-2 hover:bg-slate-50 rounded transition' : 'flex items-start gap-2';
            let textClass = 'text-sm font-bold text-slate-700';
            let dotClass = 'w-2 h-2 rounded-full bg-vial-accent';

            if (existingItem) {
                containerClass = existingItem.className;
                const textNode = existingItem.querySelector('span, div[contenteditable]');
                if (textNode) textClass = textNode.className;
                const dotNode = existingItem.querySelector('.bg-vial-accent');
                if (dotNode) dotClass = dotNode.className;
            }

            let newListHtml = '';
            data.items.forEach(item => {
                if (isDivList) {
                    newListHtml += `<div class="${containerClass}"><div class="${dotClass}"></div><span class="${textClass}" contenteditable="true">${item}</span></div>`;
                } else {
                    newListHtml += `<li class="${containerClass}"><span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-vial-accent flex-shrink-0"></span><div class="${textClass}" contenteditable="true">${item}</div></li>`;
                }
            });
            targetUl.innerHTML = newListHtml;
        }
    } else {
        console.log('Skipping list update: No matching list section found.');
    }
}
else if (data.type === 'footer') {
    const footerInfo = card.querySelector('.mt-auto') || card.lastElementChild;
    if (footerInfo) {
        // References
        if (data.references) {
            // Look for existing Ref section
            let refDiv = Array.from(footerInfo.querySelectorAll('div')).find(d => d.innerText.toLowerCase().includes('reference'));

            // If not found, look for small italic text
            if (!refDiv) refDiv = Array.from(footerInfo.querySelectorAll('div, p')).find(el => el.classList.contains('italic'));

            if (refDiv) {
                refDiv.innerHTML = `<b>References:</b> ` + data.references;
            } else if (data.references.length > 0) {
                // Create one
                const newRef = document.createElement('div');
                newRef.className = 'text-[9px] opacity-50 italic mt-2 font-mono';
                newRef.innerHTML = `<b>References:</b> ${data.references}`;
                footerInfo.prepend(newRef);
            }
        }

        // Disclaimer
        const disclaimer = Array.from(footerInfo.querySelectorAll('p')).find(p => p.innerText.toLowerCase().includes('research') || p.innerText.toLowerCase().includes('not for human'));
        if (disclaimer && data.disclaimer) {
            disclaimer.innerHTML = data.disclaimer;
        }
    }
}
else {
    renderBlock(data);
}
}

function renderBlock(data, targetCard = null, interactive = true) {
    const card = targetCard || document.getElementById('product-card');
    if (!card) return;
    const div = document.createElement('div');

    div.className = 'builder-block w-full p-8 border border-transparent hover:border-white/10 relative';

    let html = '';

    if (data.type === 'header') {
        div.className = 'builder-block w-full px-8 py-6 border-b border-white/10 flex justify-between items-start';
        div.setAttribute('data-width', '100');
        html = `<div class="flex flex-col items-start">
                    <div class="font-extrabold text-5xl tracking-tight compound-name" contenteditable="true">${data.title || 'Compound Name'}</div>
                    <div class="opacity-60 text-base font-mono mt-2 compound-subtitle" contenteditable="true">${data.subtitle || '5mg / 2mL'}</div>
                </div>
                <div class="flex flex-col items-end">
                    <div class="relative cursor-pointer group/logo" onclick="triggerUpload(this)">
                        <div class="font-bold text-xl tracking-tighter opacity-70" contenteditable="true">DailyRx</div>
                        <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                    </div>
                    <div class="opacity-50 text-xs font-mono mt-1" contenteditable="true">${data.number || '2026 CATALOG'}</div>
                </div>`;
    }
    else if (data.type === 'image') {
        div.classList.add('md:w-1/2', 'flex', 'justify-center');
        div.setAttribute('data-width', '50');

        let imgClass = 'w-full rounded shadow-2xl';
        let containerClass = 'w-full relative group/img cursor-pointer';
        let imgSrc = 'https://placehold.co/600x400/222/555?text=Image';
        let overlay = '';

        if (data.style === 'hero') {
            div.classList.remove('md:w-1/2', 'p-8');
            div.classList.add('w-full', 'p-0');
            div.setAttribute('data-width', '100');
            containerClass = 'w-full h-80 relative overflow-hidden group/img cursor-pointer';
            imgClass = 'w-full h-full object-cover';
            imgSrc = 'https://placehold.co/1200x400/111/444?text=Banner';
            overlay = `<div class="absolute inset-0 bg-gradient-to-r from-black/80 to-transparent z-10 pointer-events-none"></div>
                       <div class="absolute bottom-8 left-8 z-20 max-w-lg pointer-events-none">
                            <h1 class="text-6xl font-black text-white tracking-tighter mb-2" contenteditable="true" style="pointer-events:auto">GLP-1</h1>
                            <p class="text-white/80 font-mono text-sm" contenteditable="true" style="pointer-events:auto">AGONIST / 5MG / LYOPHILIZED</p>
                       </div>`;
        }

        html = `<div class="${containerClass}" onclick="triggerUpload(this)">
                    ${overlay}
                    <img src="${imgSrc}" class="${imgClass}">
                    <input type="file" class="hidden" accept="image/*" onchange="updateImageSrc(this)">
                </div>`;
    }
    else if (data.type === 'grid-2') {
        div.className = 'builder-block w-full p-8 grid grid-cols-2 gap-8 relative';
        const c1 = data.content1 || `<div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Col 1</h4><p class="text-xs opacity-70" contenteditable="true">Content here.</p></div>`;
        const c2 = data.content2 || `<div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Col 2</h4><p class="text-xs opacity-70" contenteditable="true">Content here.</p></div>`;
        html = `<div>${c1}</div><div>${c2}</div>`;
    }
    else if (data.type === 'grid-1-2') {
        div.className = 'builder-block w-full p-8 grid grid-cols-3 gap-8 relative';
        const c1 = data.content1 || `<div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Side</h4><p class="text-xs opacity-70" contenteditable="true">Info.</p></div>`;
        const c2 = data.content2 || `<div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Main</h4><p class="text-xs opacity-70" contenteditable="true">Content.</p></div>`;
        html = `<div class="col-span-1">${c1}</div><div class="col-span-2">${c2}</div>`;
    }
    else if (data.type === 'grid-2-1') {
        div.className = 'builder-block w-full p-8 grid grid-cols-3 gap-8 relative';
        const c1 = data.content1 || `<div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Main</h4><p class="text-xs opacity-70" contenteditable="true">Content.</p></div>`;
        const c2 = data.content2 || `<div class="p-4 bg-white/5 rounded border border-white/5"><h4 class="font-bold mb-2" contenteditable="true">Side</h4><p class="text-xs opacity-70" contenteditable="true">Info.</p></div>`;
        html = `<div class="col-span-2">${c1}</div><div class="col-span-1">${c2}</div>`;
    }
    else if (data.type === 'grid-3') {
        div.className = 'builder-block w-full p-8 grid grid-cols-3 gap-4 relative';
        html = data.content ? data.content : `<div class="p-4 bg-white/5 rounded border border-white/5">1</div><div class="p-4 bg-white/5 rounded border border-white/5">2</div><div class="p-4 bg-white/5 rounded border border-white/5">3</div>`;
    }
    else if (data.type === 'sidebar') {
        div.className = 'builder-block w-full flex relative p-0';
        const c1 = data.content1 || `<div class="w-1/3 bg-vial-accent/20 p-8 flex flex-col justify-center border-r border-white/5"><h1 class="text-4xl font-black mb-4" contenteditable="true">SIDE</h1></div>`;
        const c2 = data.content2 || `<div class="w-2/3 p-8 flex flex-col justify-center"><h2 class="text-2xl font-bold mb-2" contenteditable="true">Content</h2></div>`;
        html = `<div>${c1}</div><div>${c2}</div>`.replace(/<div>/g, '').replace(/<\/div>/g, '');
        // Hack: remove wrapper divs because sidebar needs direct flex children. Ideally we structure data better.
        // Actually, let's just use the content directly
        html = c1 + c2;
    }
    else if (data.type === 'list') {
        html = `<ul class="space-y-3">`;
        if (data.items && Array.isArray(data.items)) {
            data.items.forEach(item => {
                html += `<li class="flex items-start gap-3"><span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-vial-accent flex-shrink-0"></span><div class="opacity-70 text-sm leading-snug" contenteditable="true">${item}</div></li>`;
            });
        }
        html += `</ul>`;
    }
    else if (data.type === 'divider') {
        div.className = 'builder-block w-full px-8 py-4';
        html = `<div class="h-px bg-white/10 w-full"></div>`;
    }
    else if (data.type === 'footer') {
        div.className = 'builder-block w-full p-8 mt-auto border-t border-white/10';
        div.setAttribute('data-width', '100');

        const refs = data.references ? `<div class="ref-section mb-4 text-[10px] opacity-60 italic font-mono" contenteditable="true">${data.references}</div>` : '';

        html = `${refs}
                <div class="mb-6"><p class="text-[10px] opacity-50 leading-normal text-justify uppercase tracking-wide font-medium" contenteditable="true">${data.disclaimer || ''}</p></div>
                <div class="flex justify-between items-center border-t border-neutral-800/50 pt-4">
                    <span class="text-[10px] text-vial-accent font-mono tracking-wider" contenteditable="true">${data.ref || 'REF'}</span>
                    <span class="text-[10px] opacity-60 font-mono tracking-wider" contenteditable="true">${data.notice || 'NOTICE'}</span>
                </div>`;
    }
    else if (data.type === 'custom') {
        div.className = 'builder-block w-full border border-transparent hover:border-white/10 relative p-0';
        html = data.html;
    }

    if (html) {
        div.innerHTML = html;
        card.appendChild(div);
        if (interactive) {
            attachListeners(div);
            initDrag(div);
        }
    }
}

// --- Persistence Logic ---
function saveState() {
    const card = document.getElementById('product-card');
    const cardContainer = document.getElementById('card-container');
    if (!card) return;
    const html = card.innerHTML;
    const root = document.documentElement;
    const theme = {
        accent: getComputedStyle(root).getPropertyValue('--accent').trim(),
        bg: getComputedStyle(root).getPropertyValue('--card-bg').trim(),
        text: getComputedStyle(root).getPropertyValue('--card-text').trim()
    };
    const apiKey = localStorage.getItem('dailyrx_openai_key') || '';

    // Also save filename and card dimensions
    const filenameInput = document.getElementById('filename-input');
    const filename = filenameInput ? filenameInput.value : 'card';
    const cardWidth = cardContainer ? cardContainer.style.width : '';

    const state = { cardHtml: html, theme, apiKey, filename, cardWidth };
    localStorage.setItem('dailyrx_card_state', JSON.stringify(state));

    // Show save indicator
    showSaveIndicator();
}

// Visual feedback for auto-save
function showSaveIndicator() {
    const indicator = document.getElementById('save-indicator');
    if (!indicator) return;
    indicator.style.opacity = '1';
    setTimeout(() => {
        indicator.style.opacity = '0';
    }, 2000);
}

function loadState() {
    const stateJson = localStorage.getItem('dailyrx_card_state');
    if (!stateJson) {
        console.log('[AutoSave] No saved project found');
        return;
    }

    try {
        const state = JSON.parse(stateJson);
        const card = document.getElementById('product-card');
        const cardContainer = document.getElementById('card-container');
        const root = document.documentElement;

        if (state.cardHtml && card) {
            card.innerHTML = state.cardHtml;
            Array.from(card.children).forEach(child => {
                attachListeners(child);
                initDrag(child);
                const imgInput = child.querySelector('input[type="file"]');
                if (imgInput) imgInput.setAttribute('onchange', 'updateImageSrc(this)');
                const logoGroup = child.querySelector('.group\\/logo');
                if (logoGroup) logoGroup.setAttribute('onclick', 'triggerUpload(this)');

                // Re-initialize image resize handles
                // First, remove any stale resize handles (they don't have event listeners after restore)
                const staleHandles = child.querySelectorAll('.image-resize-handle');
                staleHandles.forEach(h => h.remove());

                // Then reinitialize for any image containers
                const imgWrapper = child.querySelector('div > img');
                if (imgWrapper && imgWrapper.parentElement) {
                    initImageResize(imgWrapper.parentElement);
                }
            });
        }
        if (state.theme) {
            if (state.theme.accent) root.style.setProperty('--accent', state.theme.accent);
            if (state.theme.bg) root.style.setProperty('--card-bg', state.theme.bg);
            if (state.theme.text) root.style.setProperty('--card-text', state.theme.text);
        }
        if (state.apiKey) {
            localStorage.setItem('dailyrx_openai_key', state.apiKey);
        }

        // Restore filename
        if (state.filename) {
            const filenameInput = document.getElementById('filename-input');
            if (filenameInput) filenameInput.value = state.filename;
        }

        // Restore card container width
        if (state.cardWidth && cardContainer) {
            cardContainer.style.width = state.cardWidth;
        }

        console.log('[AutoSave] Project restored from localStorage');
    } catch (e) { console.error('[AutoSave] Error loading state:', e); }
}

// --- PROJECT IMPORT/EXPORT (JSON) ---
function downloadProjectConfig() {
    try {
        const card = document.getElementById('product-card');
        if (!card) {
            console.error('Board not found');
            alert('Error: Board content not found.');
            return;
        }

        const projectData = {
            html: card.innerHTML,
            theme: {
                bg: document.documentElement.style.getPropertyValue('--card-bg'),
                text: document.documentElement.style.getPropertyValue('--card-text'),
                accent: document.documentElement.style.getPropertyValue('--accent')
            },
            filename: document.getElementById('filename-input')?.value || '',
            timestamp: Date.now(),
            version: '6.2.0'
        };

        const jsonStr = JSON.stringify(projectData, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = url;
        const fname = (projectData.filename || 'dailyrx_project').replace(/[^a-zA-Z0-9_-]/g, '_');
        link.download = fname + '.json';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } catch (e) {
        console.error('Failed to save project config:', e);
        alert('Could not save project file. Check console for details.');
    }
}

function uploadProjectConfig(input) {
    if (!input.files || !input.files[0]) return;

    const file = input.files[0];
    const reader = new FileReader();

    reader.onload = function (e) {
        try {
            const projectData = JSON.parse(e.target.result);
            if (!projectData.html) throw new Error('Invalid project file format');

            // Restore functionality
            const card = document.getElementById('product-card');
            card.innerHTML = projectData.html;

            if (projectData.theme) {
                if (projectData.theme.bg) updateTheme('bg', projectData.theme.bg);
                if (projectData.theme.text) updateTheme('text', projectData.theme.text);
                if (projectData.theme.accent) updateTheme('accent', projectData.theme.accent);
            }

            if (projectData.filename) {
                const fInput = document.getElementById('filename-input');
                if (fInput) fInput.value = projectData.filename;
            }

            // Re-attach all listeners
            card.querySelectorAll('.builder-block').forEach(block => {
                attachListeners(block);
                initDrag(block);
            });

            // Re-initialize image resize handles
            card.querySelectorAll('[class*="group/img"]').forEach(container => {
                if (container.querySelector('img')) {
                    initImageResize(container);
                }
            });

            // Trigger immediate save to local storage
            saveProjectToStorage();

            alert('Project loaded successfully!');

        } catch (err) {
            console.error('Error parsing project file:', err);
            alert('Failed to load project. The file might be corrupted or invalid.');
        }
        // Clear input so same file can be selected again if needed
        input.value = '';
    };

    reader.readAsText(file);
}

// Auto-save every 5 seconds
setInterval(saveState, 5000);

// Save immediately before page unload (refresh/close)
window.addEventListener('beforeunload', () => {
    saveState();
});

// Toggle Guide Modal
function toggleGuideModal(show) {
    const modal = document.getElementById('guide-modal');
    if (show) {
        modal.classList.remove('hidden');
    } else {
        modal.classList.add('hidden');
    }
}

// Auto-load when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { loadState(); loadMediaLibrary(); });
} else {
    loadState();
    loadMediaLibrary();
}

// --- MEDIA LIBRARY LOGIC ---

function toggleMediaModal(show) {
    const modal = document.getElementById('media-library-modal');
    if (show) {
        modal.classList.remove('hidden');
        renderMediaGallery();
        setTimeout(initMediaDragAndDrop, 100);
    } else {
        modal.classList.add('hidden');
    }
}

const MEDIA_DB_NAME = 'DailyRxDB';
const MEDIA_STORE_NAME = 'media_library';
const MEDIA_DB_VERSION = 1;

const MediaDB = {
    async open() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
                    db.createObjectStore(MEDIA_STORE_NAME, { keyPath: 'id' });
                }
            };
            request.onsuccess = (e) => resolve(e.target.result);
            request.onerror = (e) => reject(e.target.error);
        });
    },
    async saveImage(imageRecord) {
        try {
            const db = await this.open();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
                const store = tx.objectStore(MEDIA_STORE_NAME);
                store.put(imageRecord);
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
            });
        } catch (err) {
            console.error('IndexedDB Save Error:', err);
            if (err.name === 'QuotaExceededError') {
                alert('Browser storage is full. Delete some items or clear browser data.');
            }
        }
    },
    async getAllImages() {
        try {
            const db = await this.open();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
                const store = tx.objectStore(MEDIA_STORE_NAME);
                const request = store.getAll();
                request.onsuccess = () => {
                    // Sort by newest first (assuming ID starts with timestamp or we use logic)
                    // Our IDs are timestamp + random, so reverse sorting works for "newest first" approx
                    const results = request.result;
                    results.sort((a, b) => b.id.localeCompare(a.id));
                    resolve(results);
                };
                request.onerror = () => reject(request.error);
            });
        } catch (err) {
            console.error('IndexedDB Load Error:', err);
            return [];
        }
    },
    async deleteImage(id) {
        const db = await this.open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
            const store = tx.objectStore(MEDIA_STORE_NAME);
            store.delete(id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    },
    async clearAll() {
        const db = await this.open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
            const store = tx.objectStore(MEDIA_STORE_NAME);
            store.clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }
};

async function clearMediaLibrary() {
    if (confirm('Are you sure you want to delete ALL images from your library? This cannot be undone.')) {
        try {
            await MediaDB.clearAll();
            mediaLibrary = [];
            renderMediaGallery();
        } catch (e) {
            console.error('Failed to clear library:', e);
            alert('Error clearing library. Please try again.');
        }
    }
}

async function loadMediaLibrary() {
    mediaLibrary = await MediaDB.getAllImages();
    renderMediaGallery();
}

function processMediaFiles(files) {
    if (files && files.length > 0) {
        Array.from(files).forEach(file => {
            if (!file.type.startsWith('image/')) return;
            const reader = new FileReader();
            reader.onload = async e => {
                const imgData = {
                    id: Date.now() + Math.random().toString(36).substr(2, 9),
                    url: e.target.result,
                    name: file.name,
                    date: new Date().toLocaleDateString()
                };

                // Add to local array for immediate feedback
                mediaLibrary.unshift(imgData);
                renderMediaGallery();

                // Save to IndexedDB
                await MediaDB.saveImage(imgData);
            };
            reader.readAsDataURL(file);
        });
    }
}

function handleMediaUpload(input) {
    processMediaFiles(input.files);
    input.value = '';
}

let mediaDragInitialized = false;
function initMediaDragAndDrop() {
    if (mediaDragInitialized) return;
    const dropZone = document.getElementById('media-library-modal');
    if (!dropZone) return;

    function preventDefaults(e) { e.preventDefault(); e.stopPropagation(); }
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, preventDefaults, false);
    });

    const galleryContainer = dropZone.querySelector('.bg-zinc-950');
    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => galleryContainer?.classList.add('ring-2', 'ring-vial-accent'), false);
    });
    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => galleryContainer?.classList.remove('ring-2', 'ring-vial-accent'), false);
    });

    dropZone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        processMediaFiles(dt.files);
    }, false);

    mediaDragInitialized = true;
}

function renderMediaGallery() {
    const grid = document.getElementById('media-gallery-grid');
    const empty = document.getElementById('media-empty-state');

    if (!mediaLibrary || mediaLibrary.length === 0) {
        if (grid) grid.innerHTML = '';
        if (empty) empty.classList.remove('hidden');
        return;
    }

    if (empty) empty.classList.add('hidden');

    if (grid) {
        grid.innerHTML = mediaLibrary.map(img => `
            <div class="group relative aspect-square bg-zinc-900 rounded-lg overflow-hidden border border-white/5 hover:border-vial-accent cursor-pointer transition h-40" onclick="selectMediaImage('${img.id}')">
                <img src="${img.url}" class="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition">
                <div class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                    <span class="px-3 py-1 bg-vial-accent text-white text-xs font-bold rounded-full">Select</span>
                </div>
                <div class="absolute bottom-0 left-0 right-0 p-2 bg-black/60 text-[10px] text-zinc-300 truncate">
                    ${img.name}
                </div>
            </div>
        `).join('');
    }
}

function selectMediaImage(id) {
    const imgData = mediaLibrary.find(i => i.id === id);
    if (imgData && currentImageTarget) {
        // Apply to target
        const img = currentImageTarget.querySelector('img');
        if (img) {
            img.src = imgData.url;
            if (typeof initImageResize === 'function') {
                initImageResize(currentImageTarget);
            }
        } else {
            // Background fallback
            currentImageTarget.style.backgroundImage = `url(${imgData.url})`;
            currentImageTarget.style.backgroundSize = 'cover';
            currentImageTarget.style.backgroundPosition = 'center';
        }

        // Close modal
        toggleMediaModal(false);
        currentImageTarget = null;
    } else if (!currentImageTarget) {
        // Just browsing
        toggleMediaModal(false);
    }
}

// Toggle Magic Paste Modal
function toggleMagicPaste() {
    const modal = document.getElementById('magic-modal');
    modal.classList.toggle('hidden');
    if (!modal.classList.contains('hidden')) {
        const magicInput = document.getElementById('magic-input');
        if (magicInput) magicInput.focus();

        // Restore API key when opening modal
        const savedKey = localStorage.getItem('dailyrx_openai_key');
        const keyInput = document.getElementById('llm-key');
        if (savedKey && keyInput) keyInput.value = savedKey;
    }
}
