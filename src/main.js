import releaseCapabilities from '../electron/ai-capabilities.json';
import './style.css';
import { readPen, configurePen, penMarkup, penPressure } from './pen-input.js';
import { bindPreview } from './preview-navigation.js';
import { createBrushPreviews } from './brush-previews.js';
import { BRUSH_FAMILIES, brushKind } from './brush-types.js';
import { createBrushLibrary } from './brush-picker-popup.js';
import appLogo from '../assets/sj-paint.png';
import { STANDARD_FONTS, bindFontPicker, fontFamilyCss } from './font-catalog.js';
import { bindColorInputs, colorDialogMarkup } from './color-inputs.js';
import PROJECT from './project-format.json' with { type: 'json' };
import { VERSION } from './version.js';
import { bindCanvasResize, bindDimensions } from './canvas-resize.js';
import { PaintDocument, PAINT_LIMITS, createCanvas, createDisplayCanvas, drawNow, BLEND_MODES, LAYER_TAGS } from './engine.js';
import { assertCanvasMemory, errorMessage } from './canvas-memory.js';
import { runSearch } from './search-progress.js';
import { createDocumentView } from './document-view.js';
import { useWindowedSurface } from './stroke-surfaces.js';
import { imageProperties, fileSizeLabel } from './image-properties.js';
import { drawShape, shapeBox } from './shapes.js';
import { createCurve, curveBox, paintCurve } from './curve.js';
import { createPendingShape, paintPendingShape, pendingShapeBox, hitPendingShape, transformPendingShape } from './pending-shape.js';
import { createStroke, BRUSHES } from './brushes.js';
import { clamp, unionBox } from './math.js';
import { createEraserStroke, eraserFootprint } from './eraser.js';
import { layoutTextEditor, measureTextCaret, rasterizeRotatedTextLayout, rasterizeTextLayout } from './text-layout.js';
import { perspective, constrainStroke } from './perspective.js';
import './drawing-aids.css';
import { bindTextFrame } from './text-frame.js';
import { mirroredCursor } from './resize-cursor.js';
import { icon, SHAPES } from './icons.js';
import { SJ_TOOLS, SJ_GROUPS, SJ_DEFAULT_BAR, SJ_ICON_SIZE, loadSjLayout, saveSjLayout, normalizeSjLayout } from './sj-tools.js';
import { additionalPanes, panelId, paneButtons, paneMarkup } from './panes.js';
import { setupCatalogs } from './pane-catalogs.js';
import { setupNavigator, setupTransform } from './pane-view.js';
import { setupToolPanes } from './pane-controls.js';
import './panes.css';
import { setupPalette } from './sj-palette.js';
import { createReferenceWindow, referenceBody } from './reference-window.js';
import { createQuickMenu, QUICK_BRUSHES } from './quick-menu.js';
import { createPickerLoupe } from './picker-loupe.js';
import './reference-window.css';
import { setupPreferences, preferencesMarkup } from './preferences.js';
import './preferences.css';
import { COMMAND_TARGETS, findShortcut, keyShortcut, modifierShortcut, modifierTap, mouseShortcut, loadShortcuts, saveShortcuts } from './custom-shortcuts.js';
import { createHiddenPanels, escapeShowsPanels, savePanelsButton } from './hidden-panels.js';
import './hidden-panels.css';
import { editShortcuts, shortcutTargets } from './shortcut-dialog.js';
import { createFilterActions } from './filter-actions.js';
import { showEffect } from './effect-dialog.js';
import { timeLapse, video } from './time-lapse.js';
import { startRecovery, showRecovery } from './recovery.js';
import { installDiscovery } from './sj-discovery.js';
import { EFFECTS } from './sj-effects.js';
// The AI features and the tracer are loaded when first used, so the editor is ready to draw sooner.
const removeBackground=async(...args)=>(await import('./background-removal.js')).removeBackground(...args);
const selectObject=async(...args)=>(await import('./object-selection.js')).selectObject(...args);
const generateImage=async(...args)=>(await import('./generative-ai.js')).generateImage(...args);
const aiUpscale=async(...args)=>(await import('./sj-upscale.js')).aiUpscale(...args);
const showAiSetupUi=async()=>{const {showAiSetup,withAiUi}=await import('./ai-setup.js');return withAiUi(()=>showAiSetup());};
import { createGradientDraft, createGradientStroke, GRADIENT_TYPES } from './sj-gradient.js';
import { recognizeShape, createHoldWatch, createHeldShape, HOLD } from './sj-snap.js';
import { createPixelStroke, PIXEL_SCALES, scaledSize } from './sj-pixel.js';
import { lineFillSteps } from './sj-fill.js';
import { selectionTip, SJ_BRUSHES, DEFAULT_SJ_BRUSH, BRUSH_FIELDS, SYMMETRY_MODES, symmetryMatrices, createSjStroke, stampsSprigs, stabilized, canErase, changesPaint, drawBrushSample, normalizeBrush, loadCustomBrushes, saveCustomBrushes } from './sj-brushes.js';
import { createSprigCursor } from './sprig-cursor.js';
import { isMedia, placeApplies, settingApplies } from './natural-media.js';
import { createCloneSource, isClone } from './clone-source.js';
import { drawMaskOutline, isStraight } from './selection-outline.js';
import { CRUNCH_LIMITS, CRUNCH_SHAPES, crunch, waveformPeaks, drawPeaks, encodeWav } from './sj-crunch.js';
import { needsWorker, redrawInBackground } from './redraw-job.js';
import { withProgress } from './progress-dialog.js';
import { oraLosses } from './sj-ora.js';
import { openImageFile, saveImageFile, saveSvgFile, saveIcoFile, savePsdFile, saveOraFile, saveWebmFile, saveWavFile, openProjectFile, listRecentFiles, openRecentFile, saveProjectFile, savePaintFile, isProjectFile, readImageFile, readProjectFile, copyCanvas, pasteImage, printCanvas } from './files.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label = (s) => SJ_TOOLS.find(t=>t.tool===s)?.label??s.replaceAll('-',' ').replace(/^./,c=>c.toUpperCase());
const doc = new PaintDocument();
const state = {tool:'brush',brush:'brush',primary:'#000000',secondary:'#ffffff',primaryTransparent:false,secondaryTransparent:false,size:5,opacity:1,eraserOpacity:1,tolerance:0,zoom:1,outline:'solid',fillStyle:'none',layers:false,history:false,grid:false,rulers:false,statusBar:true,name:'Untitled',format:'png',project:false,transparentSelection:false,font:'Arial',fontSize:24,bold:false,italic:false,underline:false,strikethrough:false,textBackground:false,align:'left',theme:['dark','light'].includes(localStorage.getItem('paint-theme'))?localStorage.getItem('paint-theme'):'system',lastBrushSize:5,eraserSize:8,sjBrush:DEFAULT_SJ_BRUSH,sjStabilizer:0,sjSymmetry:'off',sjSnap:localStorage.getItem('sj-snap')==='on',pixelPerfect:true,gradientType:'linear',gradientFade:false,fillGap:4,fillExpand:0,fillAllLayers:true,wandMode:'replace',wandContiguous:true,wandAllLayers:false,measurementUnits:'pixels'};
let drag=null,stroke=null,shapePreview=null,pendingShape=null,curve=null,polygon=[],textEditor=null,raf=0,toastTimer,menuAnchor=null,activePointerId=null,hoverClient=null;
const colors=['#000000','#7f7f7f','#880015','#ed1c24','#ff7f27','#fff200','#22b14c','#00a2e8','#3f48cc','#a349a4','#ffffff','#c3c3c3','#b97a57','#ffaec9','#ffc90e','#efe4b0','#b5e61d','#99d9ea','#7092be','#c8bfe7'];
let customColors=[];try{const saved=JSON.parse(localStorage.getItem('paint-colors')||'[]');if(Array.isArray(saved))customColors=saved.filter(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)).slice(0,10);}catch{}
const btn=(id,title,img=id,extra='')=>`<button type="button" data-action="${id}" title="${title}" aria-label="${title}" ${extra}>${icon(img)}</button>`;
const toolBtn=(id,title,img=id)=>`<button type="button" data-tool="${id}" title="${title}" aria-label="${title}">${icon(img)}</button>`;

$('#app').innerHTML=`
  <header class="titlebar"><span class="appmark">${icon('palette',16)}</span><span id="title">Untitled - ${PROJECT.productName}</span><span class="title-spacer"></span><span id="view-label" role="status"></span><span class="platform-label">${PROJECT.shortName}</span></header>
  <nav class="menubar" aria-label="Main menu"><button data-menu="file">File</button><button data-menu="edit">Edit</button><button data-menu="view">View</button><button data-menu="ai">AI</button><button data-menu="sj" title="Every SJ Paint tool"><span class="sj-badge" aria-hidden="true">SJ</span>SJ Paint tools</button><span class="divider"></span>${btn('save','Save (Ctrl+S)','save')}${btn('undo','Undo (Ctrl+Z)')}${btn('redo','Redo (Ctrl+Y)')}<span class="divider" id="sj-quick-divider" hidden></span><span class="sj-quick" id="sj-quick" role="group" aria-label="Quick SJ Paint tools"></span><button id="recording-filters" data-action="filter-actions" hidden></button><span class="grow"></span><button type="button" class="update-available" id="update-available" data-action="update-open" hidden>Update available</button>${btn('settings','Settings')}</nav>
  <section class="toolbar" aria-label="Drawing tools">
    <div class="toolgroup selection-group"><div class="group-content"><div class="split"><button data-tool="select" class="large" title="Rectangular selection" aria-label="Rectangular selection">${icon('select',26)}</button><button data-menu="selection" class="split-arrow" title="Selection options" aria-label="Selection options">⌄</button></div></div><span class="group-label">Selection</span></div>
    <div class="toolgroup image-group"><div class="group-content image-tools">${btn('crop','Crop','crop')}${btn('rotate-menu','Rotate','rotate')}${btn('flip-menu','Flip','flip')}${btn('resize','Resize and skew','resize')}${btn('remove-background','Remove background','remove-background')}</div><span class="group-label">Image</span></div>
    <div class="toolgroup"><div class="group-content tool-grid">${toolBtn('pencil','Pencil')}${toolBtn('fill','Fill with color')}${toolBtn('text','Text')}${toolBtn('eraser','Eraser')}${toolBtn('picker','Color picker')}${toolBtn('zoom','Magnifier')}</div><span class="group-label">Tools</span></div>
    <div class="toolgroup brush-group"><div class="group-content"><button class="large brush-selector" data-menu="brushes" title="Brushes" aria-label="Brushes">${icon('brush',30)}<span>⌄</span></button></div><span class="group-label">Brushes</span></div>
    <div class="toolgroup shapes-group"><div class="group-content shapes-content"><div class="shape-grid">${SHAPES.map(s=>toolBtn(s,label(s))).join('')}</div><div class="shape-settings"><button id="outline" data-menu="outline" aria-label="Shape outline" title="Shape outline">${icon('pencil',15)}<span>Outline</span><span aria-hidden="true">⌄</span></button><button id="shape-fill" data-menu="fillStyle" aria-label="Shape fill" title="Shape fill">${icon('fill',15)}<span>Fill</span><span aria-hidden="true">⌄</span></button></div></div><span class="group-label">Shapes</span></div>
    <div class="toolgroup colors-group"><div class="group-content"><div class="primary-colors"><button id="primary" data-action="primary" title="Color 1" aria-label="Color 1"></button><button id="secondary" data-action="secondary" title="Color 2" aria-label="Color 2"></button></div><div><div class="palette">${colors.map(c=>`<button data-color="${c}" style="--swatch:${c}" title="${c}" aria-label="Color ${c}"></button>`).join('')}</div><div class="custom-palette" id="custom-colors"></div></div><button data-action="colors" class="color-wheel" title="Edit colors" aria-label="Edit colors"></button></div><span class="group-label">Colors</span></div>
    <div class="toolgroup layers-group"><div class="group-content">${btn('layers','Layers','layers','class="large"')}</div><span class="group-label">Layers</span></div>
    ${paneButtons()}
    <button class="collapse-tools" data-action="collapse" title="Collapse toolbar" aria-label="Collapse toolbar">⌃</button>
  </section>
  <section class="sj-bar" id="sj-bar" aria-label="SJ Paint tools"><div class="sj-shortcuts" id="sj-shortcuts"><span class="sj-badge" title="SJ Paint tools">SJ</span><div class="sj-items" id="sj-bar-items" role="group" aria-label="SJ Paint tool shortcuts"></div><button type="button" data-action="sj-customize" title="Customize the SJ bar" aria-label="Customize the SJ bar">${icon('sliders',16)}</button></div><div class="sj-options" id="wand-options" role="group" aria-label="Magic wand options" hidden>${[['replace','New selection','sel-new'],['add','Add to selection (Shift)','sel-add'],['subtract','Subtract from selection (Ctrl)','sel-sub']].map(([mode,title,img])=>`<button type="button" data-wand-mode="${mode}" title="${title}" aria-label="${title}">${icon(img,16)}</button>`).join('')}<label title="Select only the connected area"><input type="checkbox" id="wand-contiguous" checked>Contiguous</label><label title="Match colors in the whole picture, not only the active layer"><input type="checkbox" id="wand-all-layers">All layers</label></div><div class="sj-options" id="sj-brush-options" role="group" aria-label="SJ brush options" hidden><button type="button" id="sj-brush-pick" data-menu="sj-brushes" title="Choose an SJ brush"><span id="sj-brush-name"></span><span aria-hidden="true">⌄</span></button><span class="clone-options" id="clone-options" hidden><button type="button" data-action="clone-source" id="clone-source" aria-pressed="false" title="Choose the spot in the picture that the brush copies from. It reads the active layer.">Set source</button></span><label title="Smooths shaky strokes. The line follows the pointer on a short leash.">Stabilizer<input type="range" id="sj-stabilizer" min="0" max="20" value="0"></label><label title="Paints matching copies of each stroke around the middle of the picture">Symmetry<select id="sj-symmetry">${SYMMETRY_MODES.map(([id,title])=>`<option value="${id}">${title}</option>`).join('')}</select></label><label title="Hold still at the end of a stroke to turn it into a clean line, arc, ellipse, triangle or rectangle. Keep holding to resize and turn it."><input type="checkbox" id="sj-snap">Snap shapes</label><button type="button" data-action="sj-brush-edit" title="Edit brush" aria-label="Edit brush">${icon('pencil',16)}</button><button type="button" id="transparent-color" data-color="transparent" aria-label="Transparent" aria-pressed="false" title="Transparent, an SJ Paint tool. The brush erases with its own tip and texture. Right-click or Shift+click for Color 2."><span class="sj-badge" aria-hidden="true">SJ</span><span class="transparent-swatch" aria-hidden="true"></span><span class="transparent-name">Transparent</span></button></div><div class="sj-options" id="line-fill-options" role="group" aria-label="Line art fill options" hidden><label title="The widest opening in the lines that still holds the fill in">Close gaps<input type="number" id="fill-gap" min="0" max="40" value="4"></label><label title="Spread the fill this many pixels, so it reaches under the lines">Expand<input type="number" id="fill-expand" min="0" max="20" value="0"></label><label title="Read the lines from the whole picture, not only the active layer"><input type="checkbox" id="fill-all-layers" checked>All layers</label></div><div class="sj-options" id="pixel-pen-options" role="group" aria-label="Pixel pen options" hidden><label title="Remove the corner pixel of each step, so lines stay one pixel wide"><input type="checkbox" id="pixel-perfect" checked>Pixel perfect</label></div><div class="sj-options" id="gradient-options" role="group" aria-label="Gradient options" hidden><label>Type<select id="gradient-type">${GRADIENT_TYPES.map(([id,title])=>`<option value="${id}">${title}</option>`).join('')}</select></label><label title="Fade the first color out instead of blending into the second color"><input type="checkbox" id="gradient-fade">Fade to transparent</label></div></section>
  <div class="contextbar" hidden><span id="tool-label">Brush</span><div id="text-controls" hidden><select id="font" aria-label="Font family">${STANDARD_FONTS.map(name=>`<option>${esc(name)}</option>`).join('')}</select><input id="font-size" type="number" min="6" max="500" step="any" value="24" list="font-size-options" aria-label="Font size"><datalist id="font-size-options">${[8,9,10,11,12,14,16,18,20,22,24,26,28,36,48,72,96,128,172,256].map(size=>`<option value="${size}"></option>`).join('')}</datalist><button data-action="bold" title="Bold" aria-label="Bold"><b>B</b></button><button data-action="italic" title="Italic" aria-label="Italic"><i>I</i></button><button data-action="underline" title="Underline" aria-label="Underline"><u>U</u></button><button data-action="strikethrough" title="Strikethrough" aria-label="Strikethrough"><s>S</s></button><div id="text-align" role="group" aria-label="Text alignment">${['left','center','right'].map(align=>`<button type="button" data-text-align="${align}" title="${label(align)} align" aria-label="${label(align)} align">${icon(`align-${align}`,16)}</button>`).join('')}</div><label><input id="text-background" type="checkbox">Background fill</label>${btn('commit-text','Apply text','check')}</div></div>
  <main class="workspace"><aside class="sj-side" id="sj-side" aria-label="SJ Paint tool shortcuts" hidden></aside><aside class="tool-rail" id="tool-rail" aria-label="Tool settings"><label id="size-control" title="Size"><span>Size</span><input id="size" type="range" min="1" max="500" value="5" aria-label="Size" aria-orientation="vertical"><input id="size-number" type="number" min="1" max="500" value="5" aria-label="Size in pixels"></label><label id="opacity-control" title="Opacity"><span>Opacity</span><input id="opacity" type="range" min="1" max="100" value="100" aria-label="Opacity" aria-orientation="vertical"><output id="opacity-value">100%</output></label><label id="tolerance-control" title="Tolerance" hidden><span>Tolerance</span><input id="tolerance" type="range" min="0" max="100" value="0" aria-label="Tolerance" aria-orientation="vertical"><output id="tolerance-value">0%</output></label></aside><div class="workspace-hint"><span id="clone-hint" role="status" hidden></span></div><div class="viewport" id="viewport"><div id="brush-preview" aria-hidden="true" hidden></div><div class="canvas-stage" id="stage"><canvas id="canvas" aria-label="Drawing canvas"></canvas><canvas id="overlay" aria-label="Drawing interaction surface" tabindex="0"></canvas><div id="canvas-resize-preview" aria-hidden="true" hidden></div>${['nw','n','ne','w','e','sw','s','se'].map(edge=>`<div class="resize-handle" data-handle="${edge}" title="Resize canvas" aria-label="Resize canvas ${edge}"></div>`).join('')}</div></div><aside class="layers-panel" id="layers-panel" hidden><div class="panel-title"><strong>Layers</strong>${btn('layers','Close layers','close')}</div><div class="layer-actions">${btn('add-layer','Add layer','plus')}${btn('duplicate-layer','Duplicate layer','duplicate')}${btn('merge-layer','Merge down','merge')}${btn('rename-layer','Rename layer (F2)','text')}${btn('delete-layer','Delete layer','trash')}</div><div id="layer-list"></div><div class="layer-controls">${btn('layer-up','Move layer up','up')}${btn('layer-down','Move layer down','down')}<label>Opacity <input type="range" min="0" max="100" id="layer-opacity" value="100"></label></div><div class="layer-sj"><span class="sj-badge" title="SJ Paint tools">SJ</span><label>Blend <select id="layer-blend" title="How the layer mixes with the layers below it">${BLEND_MODES.map(([id,title])=>`<option value="${id}">${title}</option>`).join('')}</select></label></div><div class="layer-sj layer-flags"><label title="Painting recolors what is on the layer but cannot add to or erase its shape"><input type="checkbox" id="layer-lock">Lock alpha</label><label title="Show this layer only where the layer below it has paint"><input type="checkbox" id="layer-clip">Clip</label>${btn('group-layer','Put this layer in a new group. Move layers up or down into a group to add them.','group')}</div><div class="layer-sj layer-mask" role="group" aria-label="Layer mask"><span class="layer-mask-label">Mask</span>${btn('mask-add','Add mask. With a selection, the mask hides everything outside it.','plus')}${btn('mask-edit','Edit mask: paint to hide, erase to show','mask-edit')}${btn('mask-invert','Invert mask','mask-invert')}${btn('mask-apply','Apply mask to the layer','merge')}${btn('mask-delete','Delete mask','trash')}</div><button class="background-control" data-action="background"><span id="background-swatch"></span><span>Background</span></button></aside><aside class="layers-panel history-panel" id="history-panel" aria-label="History" hidden><div class="panel-title"><strong><span class="sj-badge" title="SJ Paint tools">SJ</span>History</strong>${btn('history','Close history','close')}</div><div class="history-actions"><button type="button" data-step="undo" title="Undo (Ctrl+Z)">${icon('undo',16)}Undo</button><button type="button" data-step="redo" title="Redo (Ctrl+Y)">${icon('redo',16)}Redo</button><output id="history-index"></output></div><div id="history-list" role="listbox" aria-label="History steps"></div></aside><aside class="layers-panel reference-panel" id="reference-panel" aria-label="Reference" hidden><div class="panel-title"><strong><span class="sj-badge" title="SJ Paint tools">SJ</span>Reference</strong>${btn('reference','Close reference','close')}</div>${referenceBody({button:(id,title,img)=>btn(id,title,img)})}</aside>${paneMarkup()}</main>
  <div class="update-notice" id="update-notice" role="status" hidden><span id="update-text"></span><button type="button" class="accent" data-action="update-download">Download</button><button type="button" data-action="update-dismiss" title="Hide this notice" aria-label="Hide this notice">${icon('close',14)}</button></div>
  <footer class="statusbar"><span id="coordinates">${icon('pencil',14)}<span>Ready</span></span><span id="selection-size"></span><span id="dimensions"></span><span id="file-size" title="Encoded file size at the last successful Open or Save"></span><span id="document-state"></span><span class="grow"></span>${btn('fit','Fit to window','fit')}<span class="zoom-box"><input id="zoom-input" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="100%" aria-label="Zoom percent"><select id="zoom-presets" aria-label="Zoom"><option value=".125">12.5%</option><option value=".25">25%</option><option value=".5">50%</option><option value=".75">75%</option><option value="1" selected>100%</option><option value="1.5">150%</option><option value="2">200%</option><option value="4">400%</option><option value="8">800%</option></select></span>${btn('zoom-out','Zoom out','minus')}<input id="zoom-slider" type="range" min="-3" max="3" step=".05" value="0" aria-label="Zoom slider">${btn('zoom-in','Zoom in','plus')}</footer>
  <div id="menu" class="menu" hidden></div><div id="submenu" class="menu submenu" role="menu" aria-label="Recent files" hidden></div><div id="toast" role="status" hidden></div><dialog id="dialog"></dialog>`;
const canvas=$('#canvas'),overlay=$('#overlay'),viewport=$('#viewport'),stage=$('#stage');
const documentView=createDocumentView({doc,stage,viewport,canvas,overlay,zoom:()=>state.zoom});
const panelsView=createHiddenPanels({viewport,focus:overlay,icon,busy:()=>activePointerId!==null||drag!==null||stroke!==null||reference.busy()});
// Browsers may leave partly visible toolbar controls clipped when Tab focuses
// them. Reveal the complete control within its existing scroll container.
for(const bar of document.querySelectorAll('.toolbar,.sj-bar,.contextbar'))bar.addEventListener('focusin',e=>{
  e.target.scrollIntoView({block:'nearest',inline:'nearest'});
});
const customColorSlots=Array.from({length:10},(_,i)=>{
  const button=document.createElement('button');button.type='button';button.setAttribute('aria-label',`Custom color ${i+1}`);
  $('#custom-colors').append(button);return button;
});
const selectionRotation=document.createElement('button');
selectionRotation.id='selection-rotation';selectionRotation.type='button';selectionRotation.title='Rotate selection';selectionRotation.setAttribute('aria-label','Rotate selection');selectionRotation.innerHTML=icon('rotate',12);selectionRotation.hidden=true;stage.append(selectionRotation);
const cursorLayer=document.createElement('div');
cursorLayer.className='cursor-layer';
stage.append(cursorLayer);
const eraserCursor=document.createElement('div');
eraserCursor.id='eraser-cursor';eraserCursor.hidden=true;eraserCursor.setAttribute('aria-hidden','true');cursorLayer.append(eraserCursor);
const brushCursor=document.createElement('div');
brushCursor.id='brush-cursor';brushCursor.hidden=true;brushCursor.setAttribute('aria-hidden','true');cursorLayer.append(brushCursor);
const sprigCursor=createSprigCursor(brushCursor);
// Shows where a clone brush copies from.
const cloneMark=document.createElement('div');
cloneMark.id='clone-mark';cloneMark.hidden=true;cloneMark.setAttribute('aria-hidden','true');cursorLayer.append(cloneMark);
const cloneSource=createCloneSource(doc);
// A ring the size of the brush follows the pointer, or the outline of a sprig when the brush stamps sprigs. Dragging the Size or
// Opacity slider shows the same brush in the middle of the workspace.
const roundBrush=()=>state.tool==='sj-brush'||BRUSHES.some(b=>b.id===state.tool);
let customBrushes=loadCustomBrushes();
const sjBrushes=()=>[...SJ_BRUSHES,...customBrushes],defaultSjBrush=SJ_BRUSHES.find(b=>b.id===DEFAULT_SJ_BRUSH),presetBrush=()=>sjBrushes().find(b=>b.id===state.sjBrush)||defaultSjBrush;
const brushChanges=new WeakMap();
function currentSjBrush(){const preset=presetBrush();return brushChanges.get(preset)??preset;}
function insideTurnedPicture(){
  if(!documentView.turn.angle)return true;
  const [x,y]=documentView.turn.local(...hoverClient);
  return x>=0&&y>=0&&x<doc.width*state.zoom&&y<doc.height*state.zoom;
}
function renderBrushCursor(){
  const rect=stage.getBoundingClientRect(), visible=viewport.getBoundingClientRect(), diameter=state.size*state.zoom;
  const inside=hoverClient&&insideTurnedPicture()&&hoverClient[0]>=Math.max(rect.left,visible.left)&&hoverClient[0]<Math.min(rect.right,visible.right)&&hoverClient[1]>=Math.max(rect.top,visible.top)&&hoverClient[1]<Math.min(rect.bottom,visible.bottom);
  const show=roundBrush()&&!sjPalette.picking()&&inside&&diameter>=6&&drag?.kind!=='pan';
  brushCursor.hidden=!show;
  if(show){const [x,y]=point({clientX:hoverClient[0],clientY:hoverClient[1]});Object.assign(brushCursor.style,{left:`${documentView.across(x)*state.zoom-diameter/2}px`,top:`${y*state.zoom-diameter/2}px`,width:`${diameter}px`,height:`${diameter}px`});}
  const brush=state.tool==='sj-brush'&&currentSjBrush();
  if(show)sprigCursor.draw(brush&&stampsSprigs(brush,sjPalette.brushColors())?brush:null,diameter,documentView.mirrored);
  const from=brush&&isClone(brush)&&cloneSource.mark(brush,inside?point({clientX:hoverClient[0],clientY:hoverClient[1]}):null,drag?.kind==='stroke'),ring=Math.max(12,diameter);
  cloneMark.hidden=!from;
  if(from)Object.assign(cloneMark.style,{left:`${documentView.across(from[0])*state.zoom-ring/2}px`,top:`${from[1]*state.zoom-ring/2}px`,width:`${ring}px`,height:`${ring}px`});
}
/** Take a press on the picture as the spot that clone brushes copy from. */
function setCloneSource([x,y]){
  cloneSource.set(x,y);updateToolState();
  const half=Math.min(32,Math.ceil(state.size/2)),left=Math.max(0,Math.floor(x)-half),top=Math.max(0,Math.floor(y)-half),near=doc.paintCanvas.getContext('2d').getImageData(left,top,Math.min(doc.width,left+half*2)-left,Math.min(doc.height,top+half*2)-top).data;
  if(!near.some((value,at)=>at%4===3&&value))toast(`The ${doc.maskEditing?'mask':'active layer'} is empty there, and that is what the brush copies from.`);
}
let brushPreviewTimer;
function showBrushPreview(){
  if(!roundBrush()&&state.tool!=='eraser')return;
  const preview=$('#brush-preview'),eraser=state.tool==='eraser',diameter=Math.max(1,state.size*state.zoom);
  const rect=viewport.getBoundingClientRect();
  const trimX=Math.max(0,(diameter-viewport.clientWidth)/2),trimY=Math.max(0,(diameter-viewport.clientHeight)/2);
  Object.assign(preview.style,{clipPath:`inset(${trimY}px ${trimX}px)`,width:`${diameter}px`,height:`${diameter}px`,borderRadius:eraser?'0':'50%',background:eraser?'#ffffff':swatchFill('primary'),opacity:String(eraser?state.eraserOpacity:state.opacity),
    left:`${rect.left+viewport.clientWidth/2-diameter/2}px`,top:`${rect.top+viewport.clientHeight/2-diameter/2}px`});
  preview.hidden=false;clearTimeout(brushPreviewTimer);brushPreviewTimer=setTimeout(()=>{preview.hidden=true;},900);
}
/** The left side of a box of the document on the stage, in CSS pixels. */
const leftOnStage=({x,width})=>Math.min(documentView.across(x),documentView.across(x+width))*state.zoom;
function renderEraserCursor(){
  const rect=stage.getBoundingClientRect(), visible=viewport.getBoundingClientRect();
  const inside=hoverClient&&insideTurnedPicture()&&hoverClient[0]>=Math.max(rect.left,visible.left)&&hoverClient[0]<Math.min(rect.right,visible.right)&&hoverClient[1]>=Math.max(rect.top,visible.top)&&hoverClient[1]<Math.min(rect.bottom,visible.bottom);
  const footprint=state.tool==='eraser'&&!sjPalette.picking()&&inside&&drag?.kind!=='pan'?eraserFootprint(...point({clientX:hoverClient[0],clientY:hoverClient[1]}),state.size):null;
  eraserCursor.hidden=!footprint;
  if(footprint)Object.assign(eraserCursor.style,{left:`${leftOnStage(footprint)}px`,top:`${footprint.y*state.zoom}px`,width:`${footprint.width*state.zoom}px`,height:`${footprint.height*state.zoom}px`});
}
// The System theme follows the operating system setting and its later changes.
const systemDark=matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){document.documentElement.dataset.theme=state.theme==='system'?(systemDark.matches?'dark':'light'):state.theme;}
systemDark.addEventListener('change',applyTheme);applyTheme();

function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,4500);}
function report(error){console.error(error);toast(errorMessage(error));}
function safe(fn){return async(...args)=>{try{return await fn(...args);}catch(e){report(e);}};}
// Text and shapes are also finished by listeners that are not wrapped in safe(). A limit that refuses them there is shown too.
window.addEventListener('error',({error})=>{if(error instanceof RangeError)toast(errorMessage(error));});
// A held stroke that reports its regions repaints only those, and a draft only where it was and is. Anything else that changes repaints everything.
let stale=false,drafted=false,painted=null,shownTitle=null;
function schedule(){if(!raf)raf=requestAnimationFrame(()=>{
  try{orCancel(()=>stroke?.flush?.());}catch(error){report(error);}finally{raf=0;}
  if(stale||drafted)render({draftOnly:!stale});else if(!showMoved()&&painted){documentView.draw({region:painted});painted=null;}
});}
function changed(){stale=true;schedule();}
/** Like changed(), when no pixel of the document is different: after a step of a draft, and after one that only moves marks on the overlay. */
function draftChanged(){drafted=true;schedule();}
function strokePainted(box){painted=unionBox(painted,box);schedule();}
doc.addEventListener('change',changed);doc.addEventListener('preview',changed);
function render({draftOnly=false}={}){
  stale=drafted=false;
  $('.statusbar').hidden=!state.statusBar;
  stage.classList.toggle('pixelated',state.zoom>=3);
  drawView({draftOnly:documentView.place()!=='all'&&draftOnly});
  const hasPendingDrawing=pendingDrawing(),dirty=doc.dirty||hasPendingDrawing?' •':'';const title=`${state.name}${dirty} - ${PROJECT.productName}`;
  if(title!==shownTitle){shownTitle=title;$('#title').textContent=title;document.title=title;window.paintDesktop?.setTitle(title);}
  renderDimensions(canvasResize.candidate||doc);
  $('#document-state').textContent=doc.dirty||hasPendingDrawing?'Unsaved changes':'';
  const file = currentFileInformation(); $('#file-size').textContent = file?.encodedBytes == null ? '' : `Size: ${fileSizeLabel(file.encodedBytes)}`;
  const geometry=doc.getSelectionGeometry({zoom:state.zoom});
  const selection=drag?.kind==='select'?box(drag.start,drag.current):pendingShape?box(pendingShape.start,pendingShape.end):geometry?{width:geometry.frameWidth,height:geometry.frameHeight}:null;
  $('#selection-size').textContent=selection?`${Math.round(selection.width)} × ${Math.round(selection.height)}px`:'';
  selectionRotation.hidden=!geometry||sjPalette.picking();
  if(geometry){selectionRotation.style.left=`${documentView.across(geometry.rotationHandle[0])*state.zoom}px`;selectionRotation.style.top=`${geometry.rotationHandle[1]*state.zoom}px`;}
  $('[data-action="undo"]').disabled=!doc.canUndo&&!hasPendingDrawing;$('[data-action="redo"]').disabled=!doc.canRedo;$('[data-action="crop"]').disabled=!doc.selection;
  if(state.layers)renderLayers();if(state.history)renderHistory();updateToolState();
  overview.update();transformPane.update();
}
/** Draw what the canvases hold, as the document and the open draft are now. */
function drawView({draftOnly=false}={}){
  if(draftOnly&&painted)documentView.draw({region:painted});
  painted=null;
  // A draft there is no memory for must not keep the picture from being drawn.
  const tried=work=>{try{return work();}catch(error){console.error(error);return null;}};
  const draft=tried(openDraft);
  documentView.draw({layerPreview:draft&&{layerId:doc.activeLayerId,box:draft.box,locked:Boolean(covering),paint:c=>tried(()=>draft.paint(c))},draftOnly});
  documentView.drawOverlay(paintOverlay);
}
/** Draw what came into view after a scroll or a resize. Returns true when that was the picture too. */
function showMoved(){
  const moved=documentView.place();
  if(moved==='all')drawView();else if(moved)documentView.drawOverlay(paintOverlay);
  return moved==='all';
}
// A ruler number can reach into view from a mark a little outside it.
const rulerFrom=start=>Math.max(0,Math.floor((start-60/state.zoom)/100)*100);
// The SJ Paint tools that fill or clear the area of a freehand outline when the button is let go.
const OUTLINE_TOOLS=['lasso-fill','lasso-erase'],drawsOutline=()=>OUTLINE_TOOLS.includes(state.tool);
/** Draw the outline of a Lasso fill or erase in progress, the only mark these tools put on the picture. Dark dashes on a light line show on pale and dark pictures. */
function paintOutline(oc,points,pen,{closed=true}={}){oc.save();oc.lineJoin='round';oc.beginPath();points.forEach(([x,y],i)=>i?oc.lineTo(pen.x(x),pen.y(y)):oc.moveTo(pen.x(x),pen.y(y)));if(closed)oc.closePath();oc.lineWidth=2*pen.line;oc.strokeStyle='#fff';oc.stroke();oc.lineWidth=pen.line;oc.strokeStyle='#222';pen.dash(oc,4,4);oc.stroke();oc.restore();}
// Every thin line goes where `pen` puts it, so that it is sharp when the picture is zoomed in. See mark-pen.js.
function paintOverlay(oc,pen){
  const {left,top,right,bottom}=documentView.bounds;
  guides.paint(oc,pen,documentView.across);
  if(state.grid&&state.zoom>=4){oc.save();oc.strokeStyle='rgba(127,127,127,.35)';oc.lineWidth=pen.line;oc.beginPath();for(let x=left;x<=right;x++){const at=pen.x(x);oc.moveTo(at,top);oc.lineTo(at,bottom);}for(let y=top;y<=bottom;y++){const at=pen.y(y);oc.moveTo(left,at);oc.lineTo(right,at);}oc.stroke();oc.restore();}
  if(state.tool==='sj-brush'&&state.sjSymmetry!=='off'){
    // Symmetry guides: one line for each mirror or spoke, through the middle of the picture.
    const count={vertical:1,horizontal:1,both:2,'radial-6':6,'radial-8':8,kaleidoscope:4}[state.sjSymmetry],radial=state.sjSymmetry.startsWith('radial'),reach=pen.length(Math.hypot(doc.width,doc.height)*state.zoom);
    oc.save();oc.translate(pen.x(doc.width/2),pen.y(doc.height/2));oc.strokeStyle='rgba(0,120,212,.7)';oc.lineWidth=pen.line;pen.dash(oc,6,4);oc.beginPath();
    for(let i=0;i<count;i++){const a=state.sjSymmetry==='horizontal'?0:radial?i*Math.PI*2/count-Math.PI/2:Math.PI/2+i*Math.PI/count;oc.moveTo(radial?0:-Math.cos(a)*reach,radial?0:-Math.sin(a)*reach);oc.lineTo(Math.cos(a)*reach,Math.sin(a)*reach);}
    oc.stroke();oc.restore();
  }
  if(state.rulers){oc.save();oc.font=`${10/state.zoom}px sans-serif`;oc.fillStyle='#777';
    // In a mirrored view a number lies on the other side of its mark and still reads from left to right.
    const number=(value,x,y)=>{if(!documentView.mirrored){oc.fillText(String(value),x,y);return;}oc.save();oc.translate(x,y);oc.scale(-1,1);oc.fillText(String(value),-pen.length(Math.ceil(oc.measureText(String(value)).width*state.zoom)),0);oc.restore();};
    for(let i=rulerFrom(left);i<right;i+=100){const at=pen.edge(i);number(i,at+pen.length(2),pen.length(12));oc.fillRect(at,0,pen.line,pen.length(5));}for(let i=Math.max(100,rulerFrom(top));i<doc.height&&i<bottom+100;i+=100)number(i,pen.length(2),pen.edge(i));oc.restore();}
  if(pendingShape)paintPendingShape(oc,pendingShape,{handles:true,pixels:false,zoom:state.zoom,pen});
  const rect=drag?.kind==='select'?box(drag.start,drag.current):null;
  if(drag?.kind==='lasso'){oc.save();oc.strokeStyle='#444';oc.lineWidth=pen.line;pen.dash(oc,4,4);oc.beginPath();drag.points.forEach(([x,y],i)=>i?oc.lineTo(pen.x(x),pen.y(y)):oc.moveTo(pen.x(x),pen.y(y)));oc.stroke();oc.restore();}
  if(drag?.kind==='outline')paintOutline(oc,drag.points,pen);
  if(stroke?.outline)paintOutline(oc,stroke.outline,pen,{closed:stroke.closed});
  if(rect){const x=pen.x(rect.x),y=pen.y(rect.y),frame=[x,y,pen.x(rect.x+rect.width)-x,pen.y(rect.y+rect.height)-y];oc.save();oc.lineWidth=pen.line;oc.strokeStyle='#fff';oc.strokeRect(...frame);oc.strokeStyle='#333';pen.dash(oc,4,4);oc.strokeRect(...frame);oc.restore();}
  // The outline and handles are hidden while the selection is being moved, resized or rotated.
  const geometry=drag?.kind==='selection-transform'?null:doc.getSelectionGeometry({zoom:state.zoom});
  if(geometry){
    if(doc.selection.outlined)drawMaskOutline(oc,doc.selection,state.zoom*Math.hypot(doc.selection.transform[0],doc.selection.transform[1]),pen);
    // The sides of a turned selection cross the pixels of the screen, so its corners stay where they are.
    const corners=isStraight(doc.selection.transform)?geometry.corners.map(([x,y])=>[pen.x(x),pen.y(y)]):geometry.corners;
    oc.save();oc.lineWidth=pen.line;oc.beginPath();corners.forEach((p,i)=>i?oc.lineTo(...p):oc.moveTo(...p));oc.closePath();oc.strokeStyle='#fff';oc.stroke();oc.strokeStyle='#333';pen.dash(oc,4,4);oc.stroke();oc.setLineDash([]);
    const k=2*pen.length(3);oc.fillStyle='#fff';oc.strokeStyle='#555';
    for(const [x,y] of geometry.handles.map(([x,y])=>[pen.x(x),pen.y(y)])){oc.fillRect(x-k/2,y-k/2,k,k);oc.strokeRect(x-k/2,y-k/2,k,k);}
    oc.restore();
  }
}
// An outline that names an SJ brush carries that brush, so the shape draws the same after the brush is edited or deleted.
const outlineBrush=()=>state.outline.startsWith('sj-')?sjBrushes().find(b=>'sj-'+b.id===state.outline)||null:null;
function shapeOptions(){return {brushPalette:sjPalette.brushColors(),stroke:state.primary,fill:state.secondary,lineWidth:state.size,opacity:state.opacity,outline:state.outline,outlineBrush:outlineBrush(),fillStyle:state.fillStyle,constrain:drag?.shift||false};}
function updatePendingStyle(){if(pendingShape)pendingShape={...pendingShape,options:{...shapeOptions(),constrain:false}};draftChanged();}
function revealHistory(){
  const list=$('#history-list'),row=list.querySelector('[aria-selected=true]');
  if(!row||!list.clientHeight)return;
  const y=row.getBoundingClientRect().top-list.getBoundingClientRect().top;
  const bottom=y+row.offsetHeight*(row.nextSibling&&list.clientHeight>=row.offsetHeight*2?2:1);
  if(y<0)list.scrollTop+=y;
  else if(bottom>list.clientHeight)list.scrollTop+=bottom-list.clientHeight;
}
function renderHistory(){
  const list=$('#history-list'),{labels,index}=doc.history,steps=['Start',...labels];
  $('#history-index').textContent=index+' of '+labels.length;
  for(const b of document.querySelectorAll('[data-step]'))b.disabled=$('.menubar [data-action="'+b.dataset.step+'"]').disabled;
  while(list.children.length>steps.length)list.lastChild.remove();
  for(const [step,label] of steps.entries()){
    let row=list.children[step];
    if(!row){row=document.createElement('button');row.type='button';row.className='history-step';row.dataset.history=String(step);row.setAttribute('role','option');list.append(row);}
    if(row.textContent!==label)row.textContent=row.title=label;
    row.dataset.number=String(step).padStart(2,'0');
    row.tabIndex=step===index?0:-1;
    row.setAttribute('aria-label',step+' '+label+(step>index?' (redo available)':''));
    row.classList.toggle('undone',step>index);row.setAttribute('aria-selected',String(step===index));
  }
  if(list.dataset.index!==String(index)){list.dataset.index=String(index);revealHistory();}
}
// The edit each thumbnail of a large picture was drawn after. Reducing a large layer takes a while, so it waits for an edit to end.
const thumbnailEdits=new WeakMap();
function renderThumbnail(c,l){
  const edit=doc.captureEditTarget().epoch;
  // A draft is not on the layer yet.
  if(documentView.partial?thumbnailEdits.has(c)&&(activePointerId!==null||thumbnailEdits.get(c)===edit):drafted&&thumbnailEdits.get(c)===edit)return;
  thumbnailEdits.set(c,edit);
  // Reduce a large layer in main memory, where it is. Drawing it straight to the thumbnail would send all of it to the graphics card,
  // where the picture needs it only when the layer is drawn there without a mask.
  const reduced=documentView.partial||l.mask?createDisplayCanvas(c.width,c.height):c,cx=reduced.getContext('2d'),scale=Math.min(c.width/doc.width,c.height/doc.height),box=[(c.width-doc.width*scale)/2,(c.height-doc.height*scale)/2,doc.width*scale,doc.height*scale];
  cx.clearRect(0,0,c.width,c.height);
  if(l.adjustment){
    cx.save();cx.translate(c.width/2,c.height/2);cx.beginPath();cx.arc(0,0,Math.min(c.width,c.height)*.36,0,2*Math.PI);
    cx.fillStyle='#fff';cx.fill();cx.clip();cx.fillStyle='#202020';cx.fillRect(0,-c.height/2,c.width/2,c.height);cx.restore();
  }else cx.drawImage(l.canvas,...box);
  if(l.mask){cx.globalCompositeOperation='destination-out';cx.drawImage(l.mask,...box);cx.globalCompositeOperation='source-over';}
  if(reduced!==c){const shown=c.getContext('2d');shown.clearRect(0,0,c.width,c.height);shown.drawImage(reduced,0,0);}
}
function tagTitle(tag){return LAYER_TAGS.find(([id])=>id===tag)?.[1]||'';}
// The row's menu: the color tag of a layer or group. It reuses the main menu element.
function showTagMenu(row,x,y){
  const group=row.dataset.key?.startsWith('group:')?doc.group(row.dataset.key.slice(6)):null,layer=group?null:doc.layers.find(l=>l.id===row.dataset.layer),item=group||layer;if(!item)return;
  commitText();closeSubmenu();if(menuAnchor)menuAnchor.setAttribute('aria-expanded','false');
  const m=$('#menu'),anchor=row.querySelector('.layer-select,.group-name');menuAnchor=anchor;
  m.classList.remove('brush-lib','menu-outline','menu-sj');m.dataset.tagTarget=group?`group:${group.id}`:`layer:${layer.id}`;
  m.setAttribute('role','menu');m.setAttribute('aria-label',`Color tag for ${item.name}`);
  m.innerHTML=`<div class="menu-heading" role="presentation"><span class="sj-badge" title="SJ Paint tools">SJ</span>Color tag</div>`+[['','None'],...LAYER_TAGS].map(([id,title])=>`<button type="button" role="menuitemradio" data-layer-tag="${id}" aria-checked="${(item.tag||'')===id}"><span><span class="tag-check">${(item.tag||'')===id?icon('check',14):''}</span>${id?`<span class="tag-swatch" data-tag="${id}" aria-hidden="true"></span>`:''}${esc(title)}</span></button>`).join('');
  if(layer)m.insertAdjacentHTML('beforeend','<hr><button type="button" role="menuitem" data-kind="adjustment-layer">Adjustment layer</button><button type="button" role="menuitem" data-kind="vector-lines">Vector lines</button>');
  m.hidden=false;m.style.left=Math.max(10,Math.min(x,innerWidth-m.offsetWidth-10))+'px';m.style.top=Math.max(10,Math.min(y,innerHeight-m.offsetHeight-10))+'px';
  (m.querySelector('[aria-checked="true"]')||m.querySelector('button'))?.focus({preventScroll:true});
}
function renderLayers(){
  const list=$('#layer-list'),focused=list.contains(document.activeElement)?document.activeElement:null;
  // Rows from the top down, with a header row above the first layer of each group.
  const items=[];for(const [place,l] of [...doc.layers].reverse().entries()){if(l.group&&(!place||items.at(-1).layer?.group!==l.group))items.push({key:`group:${l.group}`,group:doc.group(l.group)});items.push({key:`layer:${l.id}`,layer:l});}
  const wanted=new Set(items.map(item=>item.key));
  for(const row of [...list.children])if(!wanted.has(row.dataset.key))row.remove();
  for(const id of [...collapsedGroups])if(!doc.group(id))collapsedGroups.delete(id);
  for(const [index,item] of items.entries()){
    let row=[...list.children].find(row=>row.dataset.key===item.key);
    if(!row){
      row=document.createElement('div');row.dataset.key=item.key;
      if(item.group){row.className='layer-group';row.innerHTML='<span class="sj-badge" title="SJ Paint tools">SJ</span><button type="button" class="group-fold"></button><button type="button" class="layer-eye"></button><button type="button" class="group-name"></button><input type="number" class="group-opacity" min="0" max="100" title="Group opacity"><button type="button" class="group-remove" title="Ungroup" aria-label="Ungroup"></button>';row.querySelector('.group-remove').innerHTML=icon('close',13);}
      else{row.className='layer';row.dataset.layer=item.layer.id;row.innerHTML='<button type="button" class="layer-eye"></button><button type="button" class="layer-select"><canvas width="66" height="45" aria-hidden="true"></canvas><span><bdi class="layer-name"></bdi></span></button>';}
    }
    if(list.children[index]!==row)list.insertBefore(row,list.children[index]||null);
    if(item.group){
      const g=item.group,folded=collapsedGroups.has(g.id),fold=row.querySelector('.group-fold'),eye=row.querySelector('.layer-eye'),name=row.querySelector('.group-name'),opacity=row.querySelector('.group-opacity');
      fold.dataset.groupFold=g.id;fold.textContent=folded?'▸':'▾';fold.title=folded?'Show the layers in this group':'Hide the layers in this group';fold.setAttribute('aria-label',fold.title);fold.setAttribute('aria-expanded',String(!folded));
      eye.dataset.groupVisible=g.id;eye.title=`${g.visible?'Hide':'Show'} group`;eye.setAttribute('aria-label',`${eye.title} ${g.name}`);eye.setAttribute('aria-pressed',String(g.visible));
      if(eye.dataset.visibleState!==String(g.visible)){eye.innerHTML=icon(g.visible?'eye':'hidden',17);eye.dataset.visibleState=String(g.visible);}
      name.dataset.groupRename=g.id;name.textContent=g.name;name.title='Rename group';
      const gTag=tagTitle(g.tag);row.dataset.tag=g.tag||'';if(gTag){name.setAttribute('aria-label',`${g.name}, tag ${gTag}`);name.title=`Rename group. Tag: ${gTag}`;}else name.removeAttribute('aria-label');
      opacity.dataset.groupOpacity=g.id;opacity.setAttribute('aria-label',`Opacity of ${g.name}`);if(document.activeElement!==opacity)opacity.value=Math.round(g.opacity*100);
      row.querySelector('.group-remove').dataset.groupRemove=g.id;
      continue;
    }
    const l=item.layer;row.classList.toggle('grouped',Boolean(l.group));row.hidden=Boolean(l.group)&&collapsedGroups.has(l.group);
    row.classList.toggle('active',l.id===doc.activeLayerId);row.classList.toggle('masked',Boolean(l.mask));row.classList.toggle('mask-editing',l.id===doc.activeLayerId&&doc.maskEditing);
    const eye=row.querySelector('.layer-eye'), select=row.querySelector('.layer-select'), c=select.querySelector('canvas');
    eye.dataset.visible=l.id;eye.title=`${l.visible?'Hide':'Show'} layer`;eye.setAttribute('aria-label',`${eye.title} ${l.name}`);eye.setAttribute('aria-pressed',String(l.visible));
    if(eye.dataset.visibleState!==String(l.visible)){eye.innerHTML=icon(l.visible?'eye':'hidden',17);eye.dataset.visibleState=String(l.visible);}
    select.title='Select layer. Press F2 to rename.';select.dataset.layerSelect=l.id;select.setAttribute('aria-label',`Select layer ${l.name}`);select.setAttribute('aria-pressed',String(l.id===doc.activeLayerId));select.querySelector('.layer-name').textContent=l.name;
    const lTag=tagTitle(l.tag);row.dataset.tag=l.tag||'';if(lTag){select.setAttribute('aria-label',`Select layer ${l.name}, tag ${lTag}`);select.title=`Select layer. Press F2 to rename. Tag: ${lTag}`;}
    if(l.paths||l.adjustment)select.title+=' Right-click to edit '+(l.paths?'vector lines.':'adjustments.');
    c.dataset.thumb=l.id;renderThumbnail(c,l);
  }
  if(focused?.isConnected&&document.activeElement!==focused)focused.focus({preventScroll:true});
  for(const id of ['layer-lock','layer-clip','layer-blend'])$('#'+id).disabled=!!doc.activeLayer.adjustment;
  $('#layer-opacity').value=Math.round((doc.activeLayer?.opacity??1)*100);$('#layer-blend').value=doc.activeLayer?.blend??'normal';$('#layer-lock').checked=doc.activeLayer?.lockAlpha===true;$('#layer-clip').checked=doc.activeLayer?.clip===true;{const has=Boolean(doc.activeLayer?.mask);$('[data-action="mask-add"]').disabled=has;for(const id of ['mask-edit','mask-invert','mask-apply','mask-delete'])$(`[data-action="${id}"]`).disabled=!has;const edit=$('[data-action="mask-edit"]');edit.classList.toggle('active',doc.maskEditing);edit.setAttribute('aria-pressed',String(doc.maskEditing));}$('#background-swatch').style.background=doc.background||CHECKER;
}
let sjLayout=loadSjLayout();
const collapsedGroups=new Set();
const sjButton=t=>`<button type="button" ${t.tool?`data-tool="${t.tool}"`:`data-action="${t.action}"`} title="${esc(t.label)}" aria-label="${esc(t.label)}">${icon(t.icon,16)}</button>`;
function renderSjTools(){
  const shown=SJ_TOOLS.filter(t=>sjLayout.bar.includes(t.id)),quick=SJ_TOOLS.filter(t=>sjLayout.quick.includes(t.id)),left=sjLayout.position==='left';
  // The shortcuts sit in the strip under the ribbon or in the left edge of the workspace. Tool options always stay in the strip.
  const shortcuts=$('#sj-shortcuts'),home=left?$('#sj-side'):$('#sj-bar');
  if(shortcuts.parentElement!==home)home.prepend(shortcuts);
  document.body.classList.toggle('sj-left',left);document.body.style.setProperty('--sj-icon',`${sjLayout.size}px`);
  $('#sj-side').hidden=!left||!sjLayout.visible;
  $('#sj-bar-items').innerHTML=shown.length?shown.map((t,i)=>(i&&shown[i-1].group!==t.group?'<span class="sj-sep"></span>':'')+sjButton(t)).join(''):'<span class="sj-empty">No shortcuts. Use Customize to add some.</span>';
  $('#sj-quick').innerHTML=quick.map(sjButton).join('');$('#sj-quick-divider').hidden=!quick.length;
  updateToolState();
}
// Transparent makes an SJ brush erase. No other tool has a use for it, so each slot keeps its last color for them and shows the one the
// tool in use would paint with. The Color picker shows it too, since it changes the slots.
const CHECKER='repeating-conic-gradient(#bbb 0 25%,white 0 50%) 0 / 8px 8px';
const colorSlot=secondary=>secondary?'secondary':'primary';
/** What Color 1 or Color 2 is for an SJ brush: a color or 'transparent'. */
const chosenColor=slot=>state[`${slot}Transparent`]?'transparent':state[slot];
const showsTransparent=slot=>state[`${slot}Transparent`]&&['sj-brush','picker'].includes(state.tool);
const swatchFill=slot=>showsTransparent(slot)?CHECKER:state[slot];
/** Make a color or 'transparent' Color 1 or Color 2. */
function chooseColor(slot,color){
  const transparent=color==='transparent';
  state[`${slot}Transparent`]=transparent;if(!transparent)state[slot]=color;
  updateToolState();
  if(!transparent)return;
  if(!showsTransparent(slot))toast(`SJ brushes erase with Transparent. Other tools keep using ${state[slot]}.`);
  else if(state.tool==='sj-brush')warnCannotErase();
}
/** Why a stroke of the SJ brush with transparent would erase nothing. */
function eraseProblem(){
  const brush=currentSjBrush();
  if(!canErase(brush))return `${brush.label} cannot erase. Choose a color to use it, or another brush to erase.`;
  return doc.activeLayer.lockAlpha&&!doc.maskEditing?'Lock alpha is on, so Transparent cannot erase this layer.':'';
}
function warnCannotErase(){const problem=eraseProblem();if(problem)toast(problem);return Boolean(problem);}
function updateToolState(){
  $('#outline').value=state.outline;$('#shape-fill').value=state.fillStyle;
  document.querySelectorAll('[data-tool]').forEach(el=>{const active=el.dataset.tool===state.tool;el.classList.toggle('active',active);el.setAttribute('aria-pressed',String(active));});
  for(const [action,on] of [['sj-snap',state.sjSnap],['history',state.history],['sj-palette',!!$('#sj-palette') && !$('#sj-palette').hidden],['reference',!$('#reference-panel').hidden],...additionalPanes.map(([id])=>[id,!document.getElementById(panelId(id)).hidden])])document.querySelectorAll(`#sj-shortcuts [data-action="${action}"],#sj-quick [data-action="${action}"]`).forEach(el=>{el.classList.toggle('active',on);el.setAttribute('aria-pressed',String(on));});
  $('.brush-selector').classList.toggle('active',BRUSHES.some(b=>b.id===state.tool));
  for(const [slot,name] of [['primary','Color 1'],['secondary','Color 2']]){
    const button=$(`#${slot}`),title=showsTransparent(slot)?`${name}: transparent`:name;
    button.style.background=swatchFill(slot);button.title=title;button.setAttribute('aria-label',title);
  }
  {const button=$('#transparent-color');button.classList.toggle('active',state.primaryTransparent);button.setAttribute('aria-pressed',String(state.primaryTransparent));}
  for(const [i,button] of customColorSlots.entries()){
    const color=customColors[i];button.style.setProperty('--swatch',color||'transparent');button.title=color||'Add custom color';
    if(color){button.dataset.color=color;delete button.dataset.action;}
    else{button.dataset.action='colors';delete button.dataset.color;}
  }
  for(const action of ['bold','italic','underline','strikethrough']){const button=$(`[data-action="${action}"]`);button.classList.toggle('active',state[action]);button.setAttribute('aria-pressed',String(state[action]));}
  document.querySelectorAll('[data-text-align]').forEach(button=>{const active=button.dataset.textAlign===state.align;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  $('#tool-label').textContent=(BRUSHES.find(b=>b.id===state.tool)?.label||label(state.tool))+(doc.maskEditing?' on mask':'');
  $('#opacity-control').hidden=['select','lasso','picker','zoom','text','wand','lasso-erase'].includes(state.tool);{const percent=Math.round((state.tool==='eraser'?state.eraserOpacity:state.opacity)*100);$('#opacity').value=percent;$('#opacity-value').value=percent+'%';}
  $('#tolerance-control').hidden=!['fill','wand','line-fill'].includes(state.tool);$('#wand-options').hidden=state.tool!=='wand';$('#sj-brush-options').hidden=state.tool!=='sj-brush';$('#sj-brush-name').textContent=currentSjBrush().label;$('#sj-stabilizer').value=state.sjStabilizer;$('#sj-symmetry').value=state.sjSymmetry;$('#sj-snap').checked=state.sjSnap;$('#gradient-options').hidden=state.tool!=='gradient';$('#line-fill-options').hidden=state.tool!=='line-fill';$('#pixel-pen-options').hidden=state.tool!=='pixel-pen';$('#pixel-perfect').checked=state.pixelPerfect;$('#fill-gap').value=state.fillGap;$('#fill-expand').value=state.fillExpand;$('#fill-all-layers').checked=state.fillAllLayers;$('#gradient-type').value=state.gradientType;$('#gradient-fade').checked=state.gradientFade;document.querySelectorAll('[data-wand-mode]').forEach(b=>{const on=b.dataset.wandMode===state.wandMode;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});$('#text-controls').hidden=state.tool!=='text';$('.contextbar').hidden=state.tool!=='text';
  {const inStrip=sjLayout.visible&&sjLayout.position==='top';$('#sj-shortcuts').hidden=!sjLayout.visible;$('#sj-bar').hidden=!inStrip&&![...document.querySelectorAll('#sj-bar .sj-options')].some(el=>!el.hidden);}
  {const clones=state.tool==='sj-brush'&&isClone(currentSjBrush()),hint=clones?cloneSource.hint:'';if(!clones)cloneSource.ask(false);$('#clone-options').hidden=!clones;$('#clone-source').setAttribute('aria-pressed',String(cloneSource.asks));$('#clone-source').classList.toggle('active',cloneSource.asks);$('#clone-hint').hidden=!hint;if($('#clone-hint').textContent!==hint)$('#clone-hint').textContent=hint;}
  renderEraserCursor();renderBrushCursor();
  updateCursor();
  sjPalette.colorChanged();
  catalogs.update();
  toolPanes.update();
}
const PICKER_CURSOR='copy';
function updateCursor(){
  let hit=drag?.kind==='pending-shape'||drag?.kind==='selection-transform'?drag.hit:null;
  if(sjPalette.picking()){overlay.style.cursor=PICKER_CURSOR;return;}
  if(!drag&&hoverClient&&!drawsOutline()){const p=point({clientX:hoverClient[0],clientY:hoverClient[1]});hit=pendingShape?hitPendingShape(pendingShape,p,state.zoom):doc.hitSelection(p,{zoom:state.zoom});}
  overlay.style.cursor=hit?.kind==='resize'?(documentView.mirrored?mirroredCursor(hit.cursor):hit.cursor):hit?.kind==='move'?'move':hit?.kind==='rotate'?(drag?'grabbing':'grab'):state.tool==='eraser'?'none':state.tool==='text'?'text':state.tool==='zoom'?'zoom-in':state.tool==='picker'?PICKER_CURSOR:'crosshair';
}
const loadFonts=bindFontPicker($('#font'));
// Activating the tool changes routing and focus. Explicit tool choices also
// settle the prior document edit; accepted Object select must keep its mask.
function setTool(tool){sjPalette.stopPicking();if(state.tool==='eraser'&&tool!=='eraser')state.size=state.lastBrushSize;else if(state.tool!=='eraser'&&tool==='eraser'){state.lastBrushSize=state.size;state.size=state.eraserSize;}state.tool=tool;$('#size').value=$('#size-number').value=state.size;if(BRUSHES.some(b=>b.id===tool))state.brush=tool;updateToolState();}
function activateTool(tool){setTool(tool);closeMenu();overlay.focus({preventScroll:true});changed();}
function chooseTool(tool){held=null;if(tool==='text')void loadFonts();if(activePointerId!==null&&!pendingShape)cancelPointerInteraction();commitText();finishPending();if(tool!=='wand'&&!OUTLINE_TOOLS.includes(tool))doc.deselect();activateTool(tool);}
function chooseSjBrush(id){held=null;sjPalette.stopPicking();if(activePointerId!==null&&!pendingShape)cancelPointerInteraction();state.sjBrush=id;brushLibrary.remember(id);if(state.tool==='sj-brush')updateToolState();else chooseTool('sj-brush');if(state.primaryTransparent)warnCannotErase();}
// A target is the command string of a tool or brush: `tool:<id>` or `sjbrush:<id>`.
function chooseTarget(target){if(target.startsWith('command:'))void executeAction(target.slice(8));else if(target.startsWith('tool:'))chooseTool(target.slice(5));else chooseSjBrush(target.slice(8));}
// A tool in use only while a key or mouse button is down. Taking it up leaves the selection, the open draft and the focus alone,
// because the same key can turn out to be part of a command such as Ctrl+C. The first press on the picture settles the draft.
let held=null;
function holdTarget(target,press){
  endHold();if(activePointerId!==null)return;
  const previous={tool:state.tool,brush:state.brush,sjBrush:state.sjBrush};
  if(target==='tool:text')void loadFonts();
  if(target.startsWith('sjbrush:'))state.sjBrush=target.slice(8);
  setTool(target.startsWith('tool:')?target.slice(5):'sj-brush');
  held={...press,previous,used:false,ending:false};changed();
}
/** Go back to the tool from before the hold, after the stroke that is being drawn. */
function endHold(){
  if(!held)return;
  if(activePointerId!==null){held.ending=true;return;}
  // Text that was started stays open, with its tool.
  const {previous,used}=held;held=null;if(textEditor)return;
  if(used&&(curve||polygon.length))finishPending();
  state.sjBrush=previous.sjBrush;setTool(previous.tool);state.brush=previous.brush;changed();
}
const point=e=>documentView.point(e);
/** A step or a place to the right on the screen as it is in the picture, for what only needs the direction. */
const inPicture=x=>documentView.mirrored?-x:x;
function box(a,b){return {x:Math.floor(Math.min(a[0],b[0])),y:Math.floor(Math.min(a[1],b[1])),width:Math.max(1,Math.round(Math.abs(b[0]-a[0]))),height:Math.max(1,Math.round(Math.abs(b[1]-a[1])))};}
const pen = readPen();
function pressure(e){
  if (e.pointerType !== 'pen') return .5;
  if (state.tool !== 'sj-brush') return e.pressure;
  return penPressure(e, pen.response, pen.tilt.get(state.sjBrush));
}
function releasePointer(){const pointerId=activePointerId;activePointerId=null;if(pointerId!==null&&overlay.hasPointerCapture(pointerId))overlay.releasePointerCapture(pointerId);}
// The tools whose strokes say where they paint. A gradient covers the whole layer.
const reportsPaint=tool=>['pencil','eraser','pixel-pen','sj-brush'].includes(tool)||BRUSHES.some(b=>b.id===tool);
// These work on the bytes of the picture. The other strokes draw on it.
const worksOnBytes=tool=>tool==='eraser'||tool==='pixel-pen'||tool==='sj-brush'&&isMedia(currentSjBrush().effect);
/** Begin the edit and the stroke of the current tool. */
function makeStroke(secondary,[x,y]){
  const gradient=state.tool==='gradient'&&{from:secondary?state.secondary:state.primary,to:secondary?state.primary:state.secondary,type:state.gradientType,fade:state.gradientFade,opacity:state.opacity};
  if(gradient&&useWindowedSurface(doc)){beginDraft(label(state.tool));return createGradientDraft(doc,gradient);}
  const description=state.tool==='sj-brush'?currentSjBrush().label+' · '+state.size+' px':label(state.tool);
  const kept=reportsPaint(state.tool)?doc.beginStroke(description,{still:worksOnBytes(state.tool)}):null;if(!kept)doc.begin(description,{paint:true,adds:Boolean(gradient)});
  const context=doc.paintCanvas.getContext('2d'),onPaint=strokePainted;
  if(state.tool==='eraser')return createEraserStroke(context,{onPaint,kept,size:state.size,opacity:state.eraserOpacity,mode:secondary?'replace':'erase',primary:state.primary,secondary:state.secondary});
  if(gradient)return createGradientStroke(context,gradient);
  if(state.tool==='pixel-pen')return createPixelStroke(context,{onPaint,kept,color:secondary?state.secondary:state.primary,size:state.size,opacity:state.opacity,perfect:state.pixelPerfect});
  // `again` starts the same stroke over, with the same dabs, once the picture has its old pixels back. Only a stroke that has it can snap to a shape.
  if(state.tool==='sj-brush'){
    const brush=currentSjBrush(),options={onPaint,kept,batch:true,seed:Math.floor(Math.random()*4294967296),palette:sjPalette.brushColors(),secondaryColor:chosenColor(colorSlot(!secondary)),color:chosenColor(colorSlot(secondary)),size:state.size,opacity:state.opacity,mirrors:symmetryMatrices(state.sjSymmetry,doc.width,doc.height),cloneFrom:isClone(brush)?cloneSource.begin(brush,x,y):null};
    const again=()=>createSjStroke(context,brush,options),made=again();
    return {...stabilized(made,state.sjStabilizer*1.5/Math.max(.25,state.zoom)),flush:made.flush,kept,again};
  }
  const {tool}=state,options={onPaint,kept,batch:true,seed:Math.floor(Math.random()*4294967296),color:secondary?state.secondary:state.primary,secondaryColor:state.secondary,size:state.size,opacity:state.opacity};
  const again=()=>createStroke(context,tool,options);
  return {...again(),kept,again};
}
// Snap shapes: holding still at the end of a brush or pencil stroke replaces it with the clean shape it resembles. See sj-snap.js.
let snapTimer,snapFrame;
function stopHold(){clearTimeout(snapTimer);cancelAnimationFrame(snapFrame);}
const strokePoint=e=>drag?.constrain?drag.constrain(point(e)):point(e);
const snapPoint=e=>[...strokePoint(e),pressure(e),e.timeStamp];
/** Wait until the hand has held still for long enough, counting from when it came to where it is now. */
function watchHold(e){
  stopHold();if(!state.sjSnap||!stroke?.again)return;
  drag.hold??=createHoldWatch();const due=drag.due=drag.hold.move(e.clientX,e.clientY,e.timeStamp);
  // A stroke that is no shape is left alone until the hand moves on.
  if(due===drag.tried)return;
  // A slow frame can hold up where the pointer went. The browser hands that over before it draws the next one.
  snapTimer=setTimeout(()=>{snapFrame=requestAnimationFrame(safe(()=>snapStroke(due)));},Math.max(0,due-performance.now()));
}
function snapStroke(due){
  if(drag?.due!==due||!stroke?.again)return;
  drag.tried=due;const still=HOLD.still/state.zoom,shape=recognizeShape(drag.points,{least:16/state.zoom,still});if(!shape)return;
  orCancel(()=>{
    const {kept,again}=stroke;stroke.end();
    stroke=createHeldShape(shape,{stroke:drag.points,still,again:draftChanged,paint(points){
      // The picture is put back and painted again before the next frame, so nothing in between is seen.
      kept.restore();for(const {x,y,width,height} of kept.areas)strokePainted({left:x,top:y,right:x+width,bottom:y+height});
      const clean=again();for(const at of points)clean.move(...at);clean.end();
    }});
    stroke.flush();
  });
}
/** Run a step that paints. If it fails, the whole gesture is taken back, because a half painted edit could not be undone. */
function orCancel(step){try{return step();}catch(error){cancelPointerInteraction();throw error;}}
function cancelPointerInteraction() {
  if(drag?.kind==='turn'){documentView.turn.rotate(drag.angle);drag=drag.suspendedDrag;releasePointer();changed();return true;}
  if(drag?.kind==='pan'){drag=drag.suspendedDrag;releasePointer();changed();return true;}
  if(drag?.kind==='pick'){drag=null;colorPick.cancel();releasePointer();return true;}
  const pending=activePointerId!==null||drag||stroke||shapePreview||pendingShape||curve||polygon.length;
  if(!pending)return false;
  stopHold();
  // Ending frees the surfaces of the stroke. The edit is thrown away in any case, so a failure here is only logged.
  try{stroke?.end();}catch(error){console.error(error);}
  stroke=null;drag=null;shapePreview=null;pendingShape=null;curve=null;polygon=[];
  releasePointer();
  doc.cancel();
  changed();return true;
}
overlay.addEventListener('contextmenu',e=>e.preventDefault());
viewport.addEventListener('scroll',()=>{if(documentView.follows)schedule();renderEraserCursor();renderBrushCursor();if(drag?.kind==='pick')orCancel(()=>colorPick.refresh());},{passive:true});
// The scale of the screen changes when the window moves to another screen, or in the display settings. Each query sees one change.
function watchScreenScale(){matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change',()=>{schedule();watchScreenScale();},{once:true});}
watchScreenScale();
// The size is known after layout, so what came into view is drawn at once and not in the next frame.
new ResizeObserver(()=>{$('#brush-preview').hidden=true;showMoved();renderEraserCursor();renderBrushCursor();}).observe(viewport);
// A display with another scale has other screen pixels to draw marks in.
window.addEventListener('resize',()=>{showMoved();renderEraserCursor();});
overlay.addEventListener('pointerenter',e=>{hoverClient=[e.clientX,e.clientY];if(activePointerId===null)sprigCursor.enter(inPicture(e.clientX),e.clientY);renderEraserCursor();renderBrushCursor();updateCursor();});
overlay.addEventListener('pointerleave',()=>{hoverClient=null;renderEraserCursor();renderBrushCursor();updateCursor();});
// Chromium can paste the primary selection into a focused editor on middle
// release even when pointerdown was canceled. Own that release through pan
// cancellation and capture loss, including releases outside the canvas.
let middlePanPointerId=null;
document.addEventListener('pointerdown',e=>{if(e.pointerId===middlePanPointerId)middlePanPointerId=null;},true);
document.addEventListener('pointerup',e=>{if(e.button===1&&e.pointerId===middlePanPointerId){middlePanPointerId=null;e.preventDefault();}},true);
/** Run the steps of a command that looks through the whole picture. The pointer is let go first, since a dialog may cover the picture. */
function search(label,steps,inParts){releasePointer();return runSearch(doc,label,steps,toast,inParts);}
const beginPointer=safe(async e=>{
  if(e.button>2||activePointerId!==null||canvasResize.candidate)return;
  if(e.currentTarget===selectionRotation)e.preventDefault();
  if(e.button===0 && e.shiftKey && e.altKey){
    e.preventDefault(); activePointerId=e.pointerId; overlay.setPointerCapture(e.pointerId);
    drag={kind:'turn',angle:documentView.turn.angle,start:e.clientX,suspendedDrag:drag};return;
  }
  const p=point(e),secondary=e.button===2,pan=e.button===1||e.altKey&&!held;
  if(held&&!held.used&&!pan){held.used=true;finishPending();}
  const pendingHit=pendingShape&&!pan?hitPendingShape(pendingShape,p,state.zoom):null;
  if(pendingShape&&!pan&&!pendingHit)finishPending();
  activePointerId=e.pointerId;closeMenu();overlay.setPointerCapture(e.pointerId);
  // Panning changes the viewport, not the editing focus. Suppress the pointer's
  // default focus/autoscroll so text selections and deliberate toolbar focus
  // survive every ending, including blur, without a later refocus side effect.
  if(pan){e.preventDefault();if(e.button===1)middlePanPointerId=e.pointerId;drag={kind:'pan',start:[e.clientX,e.clientY],scroll:[viewport.scrollLeft,viewport.scrollTop],suspendedDrag:drag};return;}
  overlay.focus({preventScroll:true});
  // Picking for the palette takes the clicks on the picture. The tool stays the one that is chosen.
  if(sjPalette.picking()){drag={kind:'pick'};orCancel(()=>colorPick.start(e,false,pictureColors({clear:'transparent'}),sjPalette.pick));return;}
  if(pendingHit){drag={kind:'pending-shape',original:pendingShape,hit:pendingHit,start:p,current:p,shift:e.shiftKey};return;}
  if(textEditor){commitText();return;}
  if(!doc.activeLayer.visible&&!['select','lasso','zoom','picker'].includes(state.tool)){toast('Show the active layer before drawing.');return;}
  if(curve){curve.controls.push(p);if(curve.controls.length===2)finishPending();else draftChanged();return;}
  if(doc.maskEditing&&(['fill','line-fill','text','gradient'].includes(state.tool)||SHAPES.includes(state.tool))){toast('Mask editing works with the brushes, pencil, pixel pen and eraser. Turn off Edit mask to use this tool.');return;}
  if(state.tool==='sj-brush'&&state[`${colorSlot(secondary)}Transparent`]&&warnCannotErase())return;
  if(state.tool==='sj-brush'&&isClone(currentSjBrush())&&cloneSource.asks){setCloneSource(p);return;}
  // These put a selection down themselves, in the same step as their edit.
  if(state.tool==='wand'){await search('Magic wand',doc.selectByColorSteps(p[0],p[1],{tolerance:Math.round(state.tolerance*2.55),contiguous:state.wandContiguous,sampleAll:state.wandAllLayers,mode:e.ctrlKey?'subtract':e.shiftKey?'add':state.wandMode}));return;}
  if(state.tool==='line-fill'){
    const x=Math.floor(p[0]),y=Math.floor(p[1]);if(x<0||y<0||x>=doc.width||y>=doc.height){doc.deselect();return;}
    const hex=secondary?state.secondary:state.primary,ink=[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16)),alpha=Math.round(state.opacity*255);
    await search('Line art fill',lineFillSteps(doc,x,y,[...ink,alpha],{onlyActive:!state.fillAllLayers,tolerance:Math.round(state.tolerance*2.55),gap:state.fillGap,expand:state.fillExpand}));return;
  }
  if(state.tool==='fill'){await search('Fill',doc.fillSteps(Math.floor(p[0]),Math.floor(p[1]),(secondary?state.secondary:state.primary)+Math.round(state.opacity*255).toString(16).padStart(2,'0'),{tolerance:Math.round(state.tolerance*2.55),putDown:true}));return;}
  if(drawsOutline()){drag={kind:'outline',secondary,erase:state.tool==='lasso-erase',points:[p]};draftChanged();return;}
  if(state.tool==='picker'){drag={kind:'pick'};orCancel(()=>colorPick.start(e,secondary,pictureColors()));return;}
  // Another corner changes nothing in the document, whose edit has been open since the first one.
  if(state.tool==='polygon'&&polygon.length){polygon.push(p);drag={kind:'polygon',hover:p};draftChanged();return;}
  // Dropping a selection and the edit after it are one step, so a refused edit keeps the selection.
  orCancel(()=>doc.attempt(()=>pressCanvas(e,p,secondary)));
});
function pressCanvas(e,p,secondary){
  if(state.tool==='polygon'){doc.deselect();beginDraft('Polygon');polygon.push(p);drag={kind:'polygon',hover:p};draftChanged();return;}
  if(state.tool==='text'){e.preventDefault();doc.deselect();releasePointer();startText(p);return;}
  if(state.tool==='zoom'){setZoom(state.zoom*(secondary?.5:2));return;}
  if(['select','lasso'].includes(state.tool)){
    doc.setSelectionTransparency(state.transparentSelection,state.secondary);
    if(doc.selection){const hit=e.currentTarget===selectionRotation?{kind:'rotate'}:doc.hitSelection(p,{zoom:state.zoom});if(hit){if(doc.beginSelectionTransform(hit,p))drag={kind:'selection-transform',hit};return;}doc.deselect();}
    drag={kind:state.tool==='lasso'?'lasso':'select',start:p,current:p,points:[p]};draftChanged();return;
  }
  doc.deselect();
  if(SHAPES.includes(state.tool)){beginDraft(label(state.tool));drag={kind:'shape',start:p,current:p,shift:e.shiftKey};shapePreview=[...p,...p];}
  else{
    // A native text drag can cancel a captured stroke if a range spans the canvas.
    e.preventDefault();
    // The first mark is made at once. If there is no memory for it, the selection that was put down comes back.
    stroke=makeStroke(secondary,p);stroke.move(...p,pressure(e),e.timeStamp);stroke.flush?.();drag={kind:'stroke',points:[snapPoint(e)],constrain:state.tool==='gradient'?null:constrainStroke(doc,p,state.zoom)};watchHold(e);
  }
  draftChanged();
}
overlay.addEventListener('pointerdown',beginPointer);
selectionRotation.addEventListener('pointerdown',beginPointer);
overlay.addEventListener('pointermove',safe(e=>{
  if(activePointerId!==null&&e.pointerId!==activePointerId)return;
  const p=point(e);hoverClient=[e.clientX,e.clientY];sprigCursor.follow(inPicture(e.clientX),e.clientY,state.size*state.zoom);renderEraserCursor();renderBrushCursor();$('#coordinates').textContent=`${Math.round(p[0])}, ${Math.round(p[1])}px`;
  if(drag?.kind==='turn'){documentView.turn.rotate(Math.round(drag.angle+(e.clientX-drag.start)/2));changed();return;}
  if(drag?.kind==='pan'){viewport.scrollLeft=drag.scroll[0]+drag.start[0]-e.clientX;viewport.scrollTop=drag.scroll[1]+drag.start[1]-e.clientY;return;}
  if(curve){curve.hover=p;draftChanged();return;}
  if(!drag){updateCursor();return;}
  if(drag.kind==='pick'){orCancel(()=>colorPick.move(e));return;}
  if(drag.kind==='stroke'){
    const samples=e.getCoalescedEvents?.();orCancel(()=>{for(const q of samples?.length?samples:[e]){const at=snapPoint(q);stroke.move(...at);drag.points.push(at);}});
    watchHold(e);
    if(reportsPaint(state.tool)){schedule();return;}
  }
  else if(drag.kind==='pending-shape')updateHeldShape(p,e.shiftKey);
  else if(drag.kind==='selection-transform')doc.updateSelectionTransform(p);
  else if(drag.kind==='shape')updateHeldShape(p,e.shiftKey);
  else if(drag.kind==='select'){drag.current=p;}
  else if(drag.kind==='lasso'){drag.points.push(p);}
  else if(drag.kind==='outline'){for(const q of e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e]){const at=point(q),last=drag.points.at(-1);if(at[0]!==last[0]||at[1]!==last[1])drag.points.push(at);}}
  else if(drag.kind==='polygon'){drag.hover=p;}
  // A selection and most gradients change the picture itself.
  if(drag?.kind==='selection-transform'||drag?.kind==='stroke'&&!stroke?.draft)changed();else draftChanged();
}));
function updateHeldShape(current,shift){
  drag.current=current;drag.shift=shift;
  if(drag.kind==='pending-shape')pendingShape=transformPendingShape(drag.original,drag.hit,drag.start,current,{constrain:shift});
  else shapePreview=[...drag.start,...current];
}
const updateHeldModifier=safe(e=>{
  if(e.key!=='Shift'||activePointerId===null||!['shape','pending-shape'].includes(drag?.kind)||document.querySelector('dialog[open]'))return;
  const shift=e.shiftKey;if(drag.shift===shift)return;
  updateHeldShape(drag.current,shift);draftChanged();
});
document.addEventListener('keydown',updateHeldModifier);
document.addEventListener('keyup',updateHeldModifier);

// More pixels than this take long enough to fill for the window to need a turn in between.
const OUTLINE_AT_ONCE=2**23;
/** Fill or clear the area of an outline that was just drawn. A click without a drag, or an outline with no area, changes nothing. */
const fillOutline=safe(({points,secondary,erase})=>{
  const name=erase?'Lasso erase':'Lasso fill',hex=secondary?state.secondary:state.primary;
  return search(name,doc.outlineSteps(name,points,erase?null:[...[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16)),Math.round(state.opacity*255)]),doc.width*doc.height>OUTLINE_AT_ONCE);
});
/** Draw a draft that covers all of the layer on it. It stays in view until then. */
let covering=null;
const coverLayer=safe(async(name,draft)=>{
  covering=draft;draftKept=null;
  try{doc.cancel();await search(name,doc.coverSteps(name,draft.paint),true);}finally{covering=null;changed();}
});
overlay.addEventListener('pointerup',safe(e=>{
  if(e.pointerId!==activePointerId)return;activePointerId=null;
  if(!drag)return;const d=drag;
  if(d.kind==='pan'||d.kind==='turn'){drag=d.suspendedDrag;changed();return;}
  if(d.kind==='polygon')return;
  if(d.kind==='pick'){orCancel(()=>colorPick.finish(e));drag=null;return;}
  orCancel(()=>{
  if(d.kind==='stroke'){stopHold();if(state.tool==='eraser')stroke.move(...strokePoint(e));const {draft}=stroke;stroke.end();stroke=null;if(draft){drag=null;void coverLayer(label(state.tool),draft);return;}doc.commit();}
  if(d.kind==='shape'){if(d.start[0]===d.current[0]&&d.start[1]===d.current[1])doc.cancel();else if(state.tool==='curve'){curve=createCurve(d.start,d.current,{constrain:d.shift});}else{pendingShape=createPendingShape(state.tool,d.start,d.current,shapeOptions());}shapePreview=null;}
  if(d.kind==='select'){const r=box(d.start,d.current);if(d.start[0]!==d.current[0]||d.start[1]!==d.current[1])doc.selectRect(r.x,r.y,r.width,r.height);}
  if(d.kind==='lasso'&&d.points.length>2)doc.selectPolygon(d.points);
  if(d.kind==='outline'){drag=null;draftChanged();void fillOutline(d);return;}
  if(d.kind==='selection-transform')doc.commit();
  });
  // What changed the picture has said so.
  drag=null;draftChanged();
}));
for(const type of ['pointercancel','lostpointercapture'])overlay.addEventListener(type,e=>{
  if(e.pointerId!==activePointerId)return;
  // Chromium can drop the capture of a press made while a side button was already down. The stroke goes on for as long as its button does.
  if(type==='lostpointercapture'&&held?.button!==undefined&&e.buttons&7){overlay.setPointerCapture(e.pointerId);return;}
  cancelPointerInteraction();
});
window.addEventListener('blur',()=>{if(activePointerId!==null)cancelPointerInteraction();});
overlay.addEventListener('dblclick',()=>{if(state.tool==='polygon')finishPending();});
// The surface that is drawn on for a draft is the layer, once, when the draft is accepted.
let draftKept=null;
function beginDraft(name){draftKept=doc.beginStroke(name,{still:true});}
/** The shape or text that is not on the layer yet, as `paint(context)` and the `box` around its pixels, null when that is not known. `accepting` leaves out the side of a polygon that follows the pointer. */
function openDraft({accepting=false}={}){
  const covers=covering??stroke?.draft;if(covers)return covers;
  const options={...shapeOptions(),display:!accepting};
  const bent=shapePreview&&state.tool==='curve'?createCurve(shapePreview.slice(0,2),shapePreview.slice(2),{constrain:options.constrain}):curve;
  if(bent)return {box:curveBox(bent,options),paint:c=>paintCurve(c,bent,options)};
  const shape=pendingShape;if(shape)return {box:pendingShapeBox(shape),paint:c=>paintPendingShape(c,shape,{display:!accepting})};
  const points=!accepting&&polygon.length&&drag?.hover?[...polygon,drag.hover]:polygon;
  if(polygon.length&&points.length<2)return null;
  const drawn=polygon.length?[points.length<3?'line':'polygon',...points[0],...points.at(-1),{...options,constrain:false,points:points.map(([x,y])=>({x,y}))}]:shapePreview&&[state.tool,...shapePreview,options];
  if(drawn)return {box:shapeBox(...drawn),paint:c=>drawShape(c,...drawn)};
  const raster=textEditor?.el.value.trim()?textRaster({accepting}):null;
  return raster&&{box:{left:raster.x,top:raster.y,right:raster.x+raster.canvas.width,bottom:raster.y+raster.canvas.height},paint:c=>c.drawImage(raster.canvas,raster.x,raster.y)};
}
/** Draw the draft on the layer, let go of it with `clear`, and end its edit. */
function acceptDraft(draft,clear){
  if(draft){
    const {left,top,right,bottom}=draft.box??{left:0,top:0,right:doc.width,bottom:doc.height};
    // Where all of the layer can change, one copy of it is quicker than tiles.
    if(left<=0&&top<=0&&right>=doc.width&&bottom>=doc.height)doc.begin();
    else draftKept.keep({left:Math.floor(left),top:Math.floor(top),right:Math.ceil(right),bottom:Math.ceil(bottom)});
    draft.paint(doc.activeLayer.canvas.getContext('2d'));
  }
  clear();draftKept=null;doc.commit();
}
function finishPending(){
  if(pendingShape||curve||polygon.length){drag=null;releasePointer();}
  // An outline can be drawn with a brush, so finishing one can fail the way a stroke can.
  orCancel(()=>{
    if(!pendingShape&&!curve&&!polygon.length)return;
    acceptDraft(openDraft({accepting:true}),()=>{pendingShape=curve=null;polygon=[];});
  });draftChanged();
}
function startText(p){
  beginDraft('Text');
  // The text session owns this transaction after the creation pointer releases
  // ownership. The input owns caret/selection; the document compositor owns ink.
  const host=document.createElement('div');host.className='text-input-layer';
  const t=document.createElement('textarea');t.className='text-editor';t.setAttribute('aria-label','Text on canvas');t.spellcheck=false;
  t.style.left=`${p[0]*state.zoom}px`;t.style.top=`${p[1]*state.zoom}px`;t.style.width=`${Math.max(1,Math.min(400,doc.width-p[0]))*state.zoom}px`;t.style.minHeight=`${100*state.zoom}px`;
  host.append(t);stage.append(host);
  const owner={el:t,host,x:p[0],y:p[1],angle:0,layout:null,observer:null};textEditor=owner;
  const invalidate=()=>{if(textEditor!==owner)return;owner.layout=null;draftChanged();};
  t.addEventListener('input',invalidate);
  for(const event of ['input','selectionchange'])t.addEventListener(event,revealTextCaret);
  // Keep the caret in the same document coordinates as the raster. Long text
  // grows its input box and uses the document viewport, not a second scroll origin.
  t.addEventListener('scroll',()=>{if(t.scrollTop||t.scrollLeft){t.scrollTop=0;t.scrollLeft=0;invalidate();}});
  owner.frame=bindTextFrame({viewport,stage,editor:t,box:owner,view:documentView,zoom:()=>state.zoom,changed:()=>{if(textEditor!==owner)return;releaseTextRaster(owner);draftChanged();}});
  owner.observer=new ResizeObserver(()=>{owner.frame.sync();invalidate();});owner.observer.observe(t);
  styleText();t.focus();
}
/**
 * In a mirrored view text reads normally while it is typed and is turned over like the rest of the picture once it is applied. Until
 * then left and right trade places, so each line is typed on the place in the picture that it will take.
 */
const typedAlign=()=>documentView.mirrored?({left:'right',right:'left'})[state.align]??state.align:state.align;
function styleText(){if(!textEditor)return;Object.assign(textEditor.el.style,{fontFamily:fontFamilyCss(state.font),fontSize:`${state.fontSize*state.zoom}px`,fontWeight:state.bold?'bold':'normal',fontStyle:state.italic?'italic':'normal',textDecoration:'none',color:'transparent',caretColor:state.primary,background:'transparent',textAlign:typedAlign(),lineHeight:'1.2'});textEditor.layout=null;draftChanged();revealTextCaret();}
function revealTextCaret(){
  const owner=textEditor;if(!owner||owner.caretFrame)return;
  owner.caretFrame=requestAnimationFrame(()=>{
    owner.caretFrame=0;if(textEditor!==owner||document.activeElement!==owner.el)return;
    const caret=measureTextCaret(owner.el);if(!caret)return;
    const input=owner.el.getBoundingClientRect(),view=viewport.getBoundingClientRect(),paper=stage.getBoundingClientRect();
    const left=Math.max(paper.left,Math.min(paper.right,input.left+caret.left)),right=Math.max(paper.left,Math.min(paper.right,input.left+caret.right));
    const top=Math.max(paper.top,Math.min(paper.bottom,input.top+caret.top)),bottom=Math.max(paper.top,Math.min(paper.bottom,input.top+caret.bottom));
    if(left<view.left+2)viewport.scrollLeft+=left-view.left-2;else if(right>view.left+viewport.clientWidth-2)viewport.scrollLeft+=right-view.left-viewport.clientWidth+2;
    if(top<view.top+2)viewport.scrollTop+=top-view.top-2;else if(bottom>view.top+viewport.clientHeight-2)viewport.scrollTop+=bottom-view.top-viewport.clientHeight+2;
  });
}
function releaseTextRaster(owner){if(owner.raster)owner.raster.canvas.width=owner.raster.canvas.height=0;owner.raster=undefined;}
function textLayout(align){
  const owner=textEditor,el=owner.el;
  if(!owner.layout){
    if(el.scrollHeight>el.clientHeight)el.style.height=`${el.scrollHeight}px`;
    el.scrollTop=0;el.scrollLeft=0;
    owner.layout=layoutTextEditor(el,{scale:state.zoom,align});
    releaseTextRaster(owner);
  }
  return owner.layout;
}
/** The pixels of the text. `accepting` gives the ones that go into the picture, which do not depend on the view. */
function textRaster({accepting=false}={}){
  const owner=textEditor,turned=documentView.mirrored&&!accepting;
  if(documentView.mirrored&&accepting)owner.layout=null;
  const layout=textLayout(turned?typedAlign():state.align);
  if(owner.raster===undefined)owner.raster=(owner.angle||turned?rasterizeRotatedTextLayout:rasterizeTextLayout)(layout,{x:owner.x,y:owner.y,angle:owner.angle,box:[owner.el.offsetWidth/state.zoom,owner.el.offsetHeight/state.zoom],color:state.primary,background:state.textBackground?state.secondary:null,underline:state.underline,strikethrough:state.strikethrough,fontSize:state.fontSize,turned},doc);
  return owner.raster;
}
function disposeText(){const owner=textEditor;if(!owner)return;textEditor=null;cancelAnimationFrame(owner.caretFrame);owner.observer.disconnect();owner.frame.dispose();owner.host.remove();if(owner.raster)owner.raster.canvas.width=owner.raster.canvas.height=0;textPointerFocus=null;}
// A pointer-operated formatting control returns typing to its text session.
// Keyboard navigation keeps focus on the chosen control. Capture before the
// browser moves focus, and never restore into a replacement text session.
let textPointerFocus=null;
const textStyleActions=new Set(['bold','italic','underline','strikethrough','colors','primary','secondary']);
function restoreTextFocus(owner){
  if(!owner||owner.session!==textEditor||!owner.session.el.isConnected||$('#dialog').open)return;
  const el=owner.session.el;el.focus({preventScroll:true});el.setSelectionRange(owner.start,owner.end,owner.direction);
}
function takeTextFocus(control){
  const owner=textPointerFocus?.control===control?textPointerFocus:null;
  textPointerFocus=null;return owner;
}
document.addEventListener('pointerdown',e=>{
  let control=e.target.closest('button,#font,#text-background');
  if(!control&&e.target.closest('#text-controls label'))control=e.target.closest('label').querySelector('#text-background');
  const relevant=control&&(control.dataset.color||control.dataset.recent||control.dataset.textAlign||textStyleActions.has(control.dataset.action)||['font','text-background'].includes(control.id));
  textPointerFocus=relevant&&textEditor?{control,session:textEditor,start:textEditor.el.selectionStart,end:textEditor.el.selectionEnd,direction:textEditor.el.selectionDirection}:null;
},true);
document.addEventListener('keydown',()=>{textPointerFocus=null;},true);
document.addEventListener('pointercancel',()=>{textPointerFocus=null;},true);
function commitText(){
  if(!textEditor)return;
  if(!textEditor.el.value.trim()){disposeText();doc.cancel();return;}
  // A refused edit is taken back, but the text stays open.
  if(textEditor.refused){beginDraft('Text');textEditor.refused=false;}
  // Text that stays open is drawn for the view again, which in a mirrored one is not how the picture takes it.
  let placed=false;
  try{
    const draft=openDraft({accepting:true});
    try{acceptDraft(draft,()=>{});}catch(error){doc.cancel();textEditor.refused=true;throw error;}
    placed=true;
  }finally{if(!placed)textEditor.layout=null;}
  disposeText();draftChanged();
}
const zoomLabel=()=>`${Math.round(state.zoom*1000)/10}%`;
// A typed zoom percentage applies on Enter or when the box loses focus.
function applyTypedZoom(input){const percent=Number(input.value.replace('%','').trim());if(input.value.trim()&&Number.isFinite(percent)&&percent>0)setZoom(percent/100);input.value=zoomLabel();}
function setZoom(value,pointer){$('#brush-preview').hidden=true;canvasResize.cancel();if(activePointerId!==null)cancelPointerInteraction();commitText();state.zoom=Math.max(.125,Math.min(8,Number(value)));documentView.zoomAt(pointer);$('#zoom-slider').value=Math.log2(state.zoom);const select=$('#zoom-presets');let option=[...select.options].find(o=>+o.value===state.zoom);if(!option){option=new Option(`${Math.round(state.zoom*100)}%`,String(state.zoom));select.add(option);}select.value=option.value;$('#zoom-input').value=zoomLabel();changed();}
function fit(){
  // Scrollbars from the previous zoom must not reduce the next Fit result.
  // The viewport owns its responsive padding; measure its full content box.
  const css=getComputedStyle(viewport),px=name=>parseFloat(css[name])||0;
  const width=viewport.offsetWidth-px('borderLeftWidth')-px('borderRightWidth')-px('paddingLeft')-px('paddingRight');
  const height=viewport.offsetHeight-px('borderTopWidth')-px('borderBottomWidth')-px('paddingTop')-px('paddingBottom');
  const [w,h]=documentView.turn.extent(doc.width,doc.height);
  setZoom(Math.min(1,width/w,height/h));
}
viewport.addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();if(e.deltaY)setZoom(state.zoom*(e.deltaY>0?.9:1.1),e);}},{passive:false});
// A press on the workspace beside the canvas settles pending work. With nothing
// pending, drag tools start there so a stroke can begin just outside the canvas edge.
const startsOutsideCanvas=()=>state.tool!=='polygon'&&(roundBrush()||SHAPES.includes(state.tool)||['eraser','select','lasso',...OUTLINE_TOOLS].includes(state.tool));
viewport.addEventListener('pointerdown',safe(e=>{
  if(e.target!==viewport||e.button!==0||activePointerId!==null)return;
  const view=viewport.getBoundingClientRect(),onScrollbar=e.clientX-view.left-viewport.clientLeft>=viewport.clientWidth||e.clientY-view.top-viewport.clientTop>=viewport.clientHeight;
  if(!onScrollbar&&!textEditor&&!pendingShape&&!curve&&!polygon.length&&(!doc.selection||drawsOutline())&&startsOutsideCanvas()){e.preventDefault();beginPointer(e);return;}
  commitText();finishPending();doc.deselect();overlay.focus({preventScroll:true});
}));
$('#zoom-slider').addEventListener('input',e=>setZoom(2**+e.target.value));$('#zoom-presets').addEventListener('change',e=>setZoom(+e.target.value));
$('#zoom-input').addEventListener('change',e=>applyTypedZoom(e.target));$('#zoom-input').addEventListener('focus',e=>e.target.select());
$('#zoom-input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();applyTypedZoom(e.target);e.target.select();}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();e.target.value=zoomLabel();overlay.focus({preventScroll:true});}});
function changeSize(value){if(activePointerId!==null&&!pendingShape)cancelPointerInteraction();state.size=Math.round(Math.max(1,Math.min(500,Number(value)||1)));if(state.tool==='eraser')state.eraserSize=state.size;$('#size').value=$('#size-number').value=state.size;updatePendingStyle();}
$('#size').addEventListener('input',e=>{changeSize(e.target.value);showBrushPreview();});$('#size-number').addEventListener('change',e=>{changeSize(e.target.value);showBrushPreview();});
// A notch of the mouse wheel over Size or Opacity is one step, which dragging a long slider cannot hit.
for(const id of ['size','opacity'])$(`#${id}-control`).addEventListener('wheel',e=>{if(e.ctrlKey||!e.deltaY)return;e.preventDefault();const slider=$(`#${id}`),next=Math.max(+slider.min,Math.min(+slider.max,+slider.value+(e.deltaY<0?1:-1)));if(next===+slider.value)return;slider.value=next;slider.dispatchEvent(new Event('input',{bubbles:true}));},{passive:false});
$('#opacity').addEventListener('input',e=>{state[state.tool==='eraser'?'eraserOpacity':'opacity']=+e.target.value/100;$('#opacity-value').value=e.target.value+'%';updatePendingStyle();showBrushPreview();});$('#tolerance').addEventListener('input',e=>{state.tolerance=+e.target.value;$('#tolerance-value').value=e.target.value+'%';});

$('#font').addEventListener('change',e=>{state.font=e.target.value;styleText();restoreTextFocus(takeTextFocus(e.target));});$('#font-size').addEventListener('change',e=>{state.fontSize=Math.max(6,Math.min(500,+e.target.value||24));e.target.value=state.fontSize;styleText();});$('#text-background').addEventListener('change',e=>{state.textBackground=e.target.checked;styleText();restoreTextFocus(takeTextFocus(e.target));});
for(const [selector,key] of [['#layer-lock','lockAlpha'],['#layer-clip','clip']])$(selector).addEventListener('change',e=>{if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();doc.setLayer(doc.activeLayerId,{[key]:e.target.checked});});
$('#layer-blend').addEventListener('change',e=>{if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();doc.setLayer(doc.activeLayerId,{blend:e.target.value});});
$('#layer-opacity').addEventListener('change',e=>{if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();doc.setLayer(doc.activeLayerId,{opacity:+e.target.value/100});});
async function renameLayer(id=doc.activeLayerId){
  if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();
  const layer=doc.layers.find(item=>item.id===id);if(!layer)return;
  const target=doc.captureEditTarget();
  const values=await dialog('Rename layer',`<label>Name<input name="name" value="${esc(layer.name)}" required maxlength="100"></label>`);
  if(values){if(!doc.matchesEditTarget(target)){toast('The drawing changed. The layer name was kept.');return;}doc.setLayer(id,{name:values.name});}
  $(`#layer-list [data-layer-select="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
}
// Drag a layer row to a new place. A line shows where it will land. Dropping right under a group's header joins the group.
let layerDrag=null;
function layerDropTarget(clientY){
  const list=$('#layer-list'),rows=[...list.children],shown=rows.filter(row=>!row.hidden);
  const next=shown.find(row=>{const r=row.getBoundingClientRect();return clientY<r.top+r.height/2;})||null,prev=next?shown[shown.indexOf(next)-1]:shown.at(-1);
  // The layer just under the gap, counting the hidden layers of a folded group.
  const under=next?rows.slice(rows.indexOf(next)).find(row=>row.dataset.layer):null;
  const header=prev?.classList.contains('layer-group')?prev.dataset.key.slice(6):null;
  return {marker:next||prev,after:!next,aboveId:under?.dataset.layer??null,group:header&&!collapsedGroups.has(header)?header:null};
}
function clearLayerDrop(){for(const row of document.querySelectorAll('#layer-list .drop-before,#layer-list .drop-after,#layer-list .dragging'))row.classList.remove('drop-before','drop-after','dragging');}
function endLayerDrag(){clearLayerDrop();layerDrag=null;}
$('#layer-list').addEventListener('pointerdown',e=>{const row=e.target.closest('.layer');if(row&&e.button===0&&!e.target.closest('.layer-eye'))layerDrag={id:row.dataset.layer,y:e.clientY,pointer:e.pointerId,moving:false};});
addEventListener('pointermove',e=>{
  if(!layerDrag||e.pointerId!==layerDrag.pointer)return;
  if(!layerDrag.moving&&Math.abs(e.clientY-layerDrag.y)<6)return;
  layerDrag.moving=true;clearLayerDrop();
  const list=$('#layer-list'),edge=list.getBoundingClientRect();if(e.clientY<edge.top+24)list.scrollTop-=14;else if(e.clientY>edge.bottom-24)list.scrollTop+=14;
  $(`#layer-list [data-layer="${CSS.escape(layerDrag.id)}"]`)?.classList.add('dragging');
  const target=layerDropTarget(e.clientY);target.marker?.classList.add(target.after?'drop-after':'drop-before');
});
addEventListener('pointerup',safe(e=>{
  if(!layerDrag||e.pointerId!==layerDrag.pointer)return;
  const {id,moving}=layerDrag,target=moving?layerDropTarget(e.clientY):null;endLayerDrag();
  if(!target)return;
  if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();
  doc.placeLayer(id,target.aboveId,target.group);
}));
addEventListener('pointercancel',e=>{if(layerDrag&&e.pointerId===layerDrag.pointer)endLayerDrag();});
addEventListener('keydown',e=>{if(e.key==='Escape'&&layerDrag)endLayerDrag();},true);
new ResizeObserver(revealHistory).observe($('#history-list'));
$('#history-list').addEventListener('keydown',safe(e=>{
  const {index,labels}=doc.history;
  const step={ArrowUp:index-1,ArrowDown:index+1,Home:0,End:labels.length}[e.key];
  if(step==null)return;
  e.preventDefault();e.stopPropagation();
  actions['history-step'](e,Math.max(0,Math.min(step,labels.length)));
  renderHistory();
  $('#history-list').children[doc.history.index]?.focus();
}));
$('#history-list').addEventListener('click',safe(e=>{const row=e.target.closest('[data-history]');if(row)actions['history-step'](e,Number(row.dataset.history));}));
$('#layer-list').addEventListener('change',safe(e=>{const id=e.target.dataset?.groupOpacity;if(!id)return;if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();doc.setGroup(id,{opacity:Math.max(0,Math.min(100,Number(e.target.value)||0))/100});}));
$('#layer-list').addEventListener('contextmenu',e=>{const row=e.target.closest('.layer,.layer-group');if(!row)return;e.preventDefault();const r=row.getBoundingClientRect(),fromKeyboard=e.button!==2;showTagMenu(row,fromKeyboard?r.left+24:e.clientX,fromKeyboard?r.bottom:e.clientY);});
$('#layer-list').addEventListener('dblclick',safe(async e=>{
  if(e.target.matches('.layer-name'))await renameLayer(e.target.closest('[data-layer]').dataset.layer);
}));

let activeDialog=null;
async function dialog(title,body,submit='OK',alternate=null,cancel='Cancel'){
  closeMenu();activeDialog?.finish(null);
  const d=$('#dialog');
  d.setAttribute('aria-labelledby','dialog-title');
  d.innerHTML=`<form method="dialog"><h2 id="dialog-title">${esc(title)}</h2><div class="dialog-content">${body}</div><footer>${cancel?`<button type="button" id="dialog-cancel">${esc(cancel)}</button>`:''}${alternate?`<button type="button" id="dialog-alternate">${esc(alternate)}</button>`:''}<button class="accent" type="submit">${esc(submit)}</button></footer></form>`;
  const form=d.querySelector('form');
  return new Promise(resolve=>{
    const owner={finish(result){
      if(activeDialog!==owner)return;
      activeDialog=null;d.oncancel=null;d.close();resolve(result);
    }};
    activeDialog=owner;
    // Resolve from this invocation's controls. A queued close event from an
    // earlier dialog must never submit or cancel its replacement.
    form.onsubmit=e=>{e.preventDefault();owner.finish(Object.fromEntries(new FormData(form)));};
    d.oncancel=e=>{e.preventDefault();owner.finish(null);};
    if(cancel)form.querySelector('#dialog-cancel').onclick=()=>owner.finish(null);
    if(alternate)form.querySelector('#dialog-alternate').onclick=()=>owner.finish({...Object.fromEntries(new FormData(form)),alternate:true});
    d.showModal();
  });
}
function settleForOutput(){commitText();finishPending();doc.commitSelection();}
async function canDiscard({fileOperationOwned=false}={}){
  settleForOutput();if(!doc.dirty)return true;
  const target=doc.captureEditTarget();
  let choice;
  if(window.paintDesktop?.confirmSaveChanges)choice=await window.paintDesktop.confirmSaveChanges();
  else {const answer=await dialog('Unsaved changes',`<p>Save changes to ${esc(state.name)}?</p>`,'Save',"Don't save");choice=answer?.alternate?'discard':answer?'save':'cancel';}
  if(!doc.matchesEditTarget(target)){toast('The drawing changed. Your work has been kept.');return false;}
  if(choice==='discard')return true;
  if(choice!=='save')return false;
  const saved = await (fileOperationOwned ? saveCurrent() : withFileOperation(saveCurrent));
  return Boolean(saved && !doc.dirty);
}
// A pasted image lands on the first fully visible document pixel, which is
// the top left one on the screen also in a mirrored view. Only the
// first paste into an untouched new document grows the canvas to fit it.
// Other apps receive copied pixels as they look on the document background,
// so erased or empty areas arrive in the background color instead of
// transparent. Pasting that same image back here restores its transparency.
let copied=null;
async function copyShown(source){
  const {background}=doc;
  // Each part of a large picture takes a while, so the window gets a turn in between. The copy is asked for at once, while the key or click still counts.
  const prepare=async()=>{
    if(background===null)return source;
    await nextTurn();
    const shown=createCanvas(source.width,source.height);
    await nextTurn();
    const c=shown.getContext('2d');c.fillStyle=background;c.fillRect(0,0,shown.width,shown.height);c.drawImage(source,0,0);drawNow(shown);
    await nextTurn();return shown;
  };
  const picture=prepare();await copyCanvas(picture);
  const shown=await picture;copied=shown===source?null:{shown,source};
}
const nextTurn=()=>new Promise(resolve=>setTimeout(resolve));
// Compares in strips of about a million pixels, so two full copies of a large picture are never held at once.
function samePixels(a,b){
  const w=a.width,rows=Math.max(1,Math.floor(2**20/w)),ca=a.getContext('2d'),cb=b.getContext('2d');
  for(let y=0;y<a.height;y+=rows){
    const n=Math.min(rows,a.height-y),p=new Uint32Array(ca.getImageData(0,y,w,n).data.buffer),q=new Uint32Array(cb.getImageData(0,y,w,n).data.buffer);
    for(let i=0;i<p.length;i++)if(p[i]!==q[i])return false;
  }
  return true;
}
function ownCopy(pasted){
  if(!pasted||!copied||typeof pasted.getContext!=='function'||pasted.width!==copied.shown.width||pasted.height!==copied.shown.height)return pasted;
  if(!samePixels(pasted,copied.shown))return pasted;
  const original=createCanvas(pasted.width,pasted.height);original.getContext('2d').drawImage(copied.source,0,0);return original;
}
function visibleCanvasOrigin(width){
  const view=viewport.getBoundingClientRect(),paper=stage.getBoundingClientRect();
  const origin=(start,size)=>Math.max(0,Math.min(size-1,Math.ceil(start/state.zoom)));
  if(documentView.turn.angle){
    const [u,v]=documentView.turn.visible();
    const left=origin(u,doc.width);
    return {x:documentView.mirrored?doc.width-left-width:left,y:origin(v,doc.height)};
  }
  const left=origin(view.left+viewport.clientLeft-paper.left,doc.width);
  return {x:documentView.mirrored?doc.width-left-width:left,y:origin(view.top+viewport.clientTop-paper.top,doc.height)};
}
// An image too large for the document limits is offered at the largest size that fits.
// That image arrives as an ImageBitmap. Unless it became the selection, the image is let go here whatever the answer: waiting
// for the browser to do that can hold several hundred megabytes until it stalls a later edit.
async function placePaste(image){
  try{await placeCanvas(image);}finally{if(typeof image.getContext!=='function')image.close();else if(doc.selection?.canvas!==image)image.width=image.height=0;}
}
async function placeCanvas(image){
  const untouched=!doc.canUndo&&!doc.canRedo&&!doc.dirty&&!currentFileInformation();
  const growCanvas=untouched&&(image.width>doc.width||image.height>doc.height);
  const scale=doc.pasteScale(image.width,image.height,{growCanvas});
  if(!scale){toast('This picture has no room left for a pasted image.');return;}
  if(scale<1){
    const width=Math.max(1,Math.floor(image.width*scale)),height=Math.max(1,Math.floor(image.height*scale)),target=doc.captureEditTarget();
    // The document only gets the smaller copy, so it cannot check this one.
    if(typeof image.getContext==='function')assertCanvasMemory(image);
    const answer=await dialog('Paste',`<p>This image is ${image.width} × ${image.height} pixels, which is more than this picture can hold.</p><p>Paste it at ${width} × ${height} pixels instead?</p>`,'Paste smaller');
    if(!answer)return;
    if(!doc.matchesEditTarget(target)){toast('Paste canceled because the drawing changed.');return;}
    const small=createCanvas(width,height),c=small.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(image,0,0,width,height);image=small;
  }
  doc.pasteCanvas(image,{...(growCanvas?{growCanvas}:visibleCanvasOrigin(image.width)),owned:true});state.tool='select';sjPalette.stopPicking();changed();
}
function loadImage(result,target){if(!result)return;doc.loadPicture(result,target);state.name=result.name.replace(/\.[^.]+$/,'');state.project=false;const format=result.format||result.name.split('.').at(-1).toLowerCase();state.format=['tif','tiff'].includes(format)?'tiff':['jpg','jpeg'].includes(format)?'jpeg':['png','webp','bmp','gif'].includes(format)?format:'png';fit();}
/** Show the picture turned over left to right, or as it is. Only the view changes. Nothing happens while the pointer holds something. */
function toggleMirror(){
  if(activePointerId!==null||canvasResize.candidate||textEditor?.frame.active)return;
  documentView.setMirrored(!documentView.mirrored);
  $('#view-label').innerHTML=documentView.mirrored?'<span class="sj-badge" title="SJ Paint tools"></span>Mirrored view':'';
  if(textEditor){styleText();textEditor.frame.sync();}
  // The pointer is at another place in the picture now.
  if(hoverClient){const at=point({clientX:hoverClient[0],clientY:hoverClient[1]});sprigCursor.enter(inPicture(hoverClient[0]),hoverClient[1]);if(curve)curve.hover=at;else if(drag?.kind==='polygon')drag.hover=at;}
  changed();
}
let fileOperation = false, documentFile = null;
const lapse=timeLapse(doc,toast);
async function recordingOptions(){
  if(await lapse.options(dialog,esc)) recovery?.recordingChanged();
}
async function exportReplay(){
  if(!lapse.count) return recordingOptions();
  const controller=new AbortController();
  const pending=dialog('Export time-lapse','<progress id="replay-progress" max="1" value="0"></progress>','Cancel',null,null);
  pending.then(()=>controller.abort());
  const progress=$('#replay-progress');
  let bytes;
  try {
    const {images}=await lapse.snapshot();
    if(!images.length) throw new Error('There are no recorded frames.');
    bytes=await video(images,n=>progress.value=n,controller.signal);
  } finally { if(progress.isConnected && progress.closest('dialog')?.open) activeDialog?.finish(null); }
  if(bytes){const saved=await saveWebmFile(bytes,state.name);if(saved)toast('Exported '+saved.name);}
}
const recovery = startRecovery({
  lapse,
  doc, desktop: window.paintDesktop, storage: localStorage, name: () => state.name,
  report: toast, busy: () => activePointerId !== null || Boolean(fileOperation || pendingDrawing()),
});
async function recoveryDialog(startup = false) {
  if (!recovery) return;
  try {
    await showRecovery({
      desktop: window.paintDesktop, recovery, doc, state, dialog, esc, report: toast, startup,
      ready: () => !doc.dirty && !activeDialog && !fileOperation && !pendingDrawing() && !menuAnchor &&
        activePointerId === null && state.name === 'Untitled' && !currentFileInformation(),
      replace: load => withFileOperation(async () => {
        if (!await canDiscard({fileOperationOwned:true})) return;
        await load();
        documentFile = null;
        fit();
        changed();
      }),
    });
  } catch { toast('Could not open the recovery copy. Your current drawing is unchanged.'); }
}
function recoveryOptions() {
  if (!recovery) return '';
  return `<fieldset class="recovery-settings"><legend>Drawing recovery</legend>
    <label class="settings-check"><input type="checkbox" name="recovery" ${recovery.enabled?'checked':''}>Keep a local recovery copy of unsaved work</label>
    <p class="hint">Turning this off removes the current automatic copy. Earlier copies stay available.</p>
    <button id="review-recovery" type="button">Recover drawings…</button>
    ${recovery.warning ? '<p role="status">' + esc(recovery.warning) + '</p>' : ''}
  </fieldset>`;
}
function rememberDocumentFile(target, format, encodedBytes) {
  documentFile = { target, format, generation: doc.captureEditTarget().generation,
    encodedBytes: Number.isSafeInteger(encodedBytes) && encodedBytes >= 0 ? encodedBytes : null };
}
function currentFileTarget(format) {
  const file = currentFileInformation();
  return file?.format === format ? file.target : undefined;
}
function currentFileInformation() { return documentFile?.generation === doc.captureEditTarget().generation ? documentFile : null; }
async function withFileOperation(operation) {
  if (fileOperation) { toast('Finish the current file operation first.'); return; }
  fileOperation = true;
  try { return await operation(); } finally { fileOperation = false; }
}
async function openDocument(picker) {
  if (!await canDiscard({fileOperationOwned:true})) return;
  const target = doc.captureEditTarget(), result = await picker();
  if (!result) return;
  if (result.missing) { toast(`${result.name ? `"${result.name}"` : 'That file'} was moved or deleted, so it was removed from Recent. Your drawing is unchanged.`); void refreshRecent(); return; }
  if (!doc.matchesEditTarget(target)) { toast('Open canceled because the drawing changed.'); return; }
  if (!result.data) loadImage(result, target);
  else {
    if (result.format === 'paint' || result.raster) doc.loadRaster(result.data);
    else await doc.load(result.data);
    state.name = result.name.replace(/\.[^.]+$/, '');
    state.project = true; state.format = result.format;
    fit();
  }
  rememberDocumentFile(result.targetFormat === state.format ? result.target : undefined, state.format, result.encodedBytes);
  void refreshRecent();
  if (result.notice) toast(result.notice);
}
async function saveDocument(format, name, { saveAs = false } = {}) {
  settleForOutput();
  const target = doc.captureEditTarget(), revision = doc.revision;
  const project = format === 'paint' || format === PROJECT.extension;
  const losesSettings = format === 'paint' && doc.hasSjLayerSettings;
  const flattens = !project && doc.needsLayeredSave;
  const canMarkSaved = !losesSettings && !flattens && (project || !state.project);
  if (flattens || losesSettings) {
    const choice = await dialog(
      flattens ? 'Save as flattened image?' : 'Save without SJ layer settings?',
      `<p>${flattens ? 'The image combines visible layers.' : 'This Paint file cannot keep blend modes, alpha lock, clipping, masks, groups, color tags, guides or editable paths. Adjustment layers flatten the picture.'} Save a .sjpaint project to keep all layer settings. Otherwise the drawing stays open with unsaved changes.</p>`,
      flattens ? 'Save image' : 'Save anyway', 'Save .sjpaint');
    if (!choice) return false;
    if (!doc.matchesEditTarget(target)) { toast('Save canceled because the drawing changed.'); return false; }
    if (choice.alternate) return saveDocument(PROJECT.extension, name, { saveAs: true });
  }
  const destination = saveAs ? undefined : currentFileTarget(format);
  const options = { target: destination, resolution: doc.resolution };
  const receipt = format === 'paint' ? await savePaintFile(doc, name, options) : format === PROJECT.extension ?
    await saveProjectFile(await doc.projectText(), name, options) : await saveImageFile(doc.composite(), format, name, options);
  if (!receipt || doc.captureEditTarget().generation !== target.generation) return;
  state.name = receipt.name ? receipt.name.replace(/\.[^.]+$/, '') : name; state.format = format;
  state.project = project;
  rememberDocumentFile(receipt.target, format, receipt.encodedBytes);
  void refreshRecent();
  if (canMarkSaved) { doc.markSaved(revision); if (recovery) await recovery.settled(); }
  else toast('Image exported. Save a project to preserve editable layers.');
  changed();
  return doc.matchesEditTarget(target);
}
function saveCurrent(){return state.project?saveDocument(state.format==='paint'?'paint':PROJECT.extension,state.name):state.name==='Untitled'&&!currentFileTarget(state.format)?saveAs():saveDocument(state.format,state.name);}
async function saveAs() {
  settleForOutput();
  const target = doc.captureEditTarget();
  const pending = dialog('Save image', `<label>File name<input name="name" value="${esc(state.name)}" required></label><label>File type<select name="format"><option value="png">PNG image (.png)</option><option value="jpeg">JPEG image (.jpg)</option><option value="bmp">Bitmap image (.bmp)</option><option value="webp">WebP image (.webp)</option><option value="gif">GIF image (.gif)</option><option value="tiff">TIFF image (.tiff)</option><option value="paint">Paint project (.paint)</option><option value="${PROJECT.extension}">${PROJECT.shortName} project (.${PROJECT.extension})</option></select></label><p class="hint">Paint projects preserve visible layers at full opacity. ${PROJECT.shortName} projects also preserve hidden layers and layer opacity.</p>`, 'Save');
  $('#dialog [name="format"]').value=state.name==='Untitled' && !currentFileInformation() && doc.needsLayeredSave ? PROJECT.extension : state.format;
  const values=await pending;
  if (values && doc.matchesEditTarget(target)) return saveDocument(values.format, values.name, { saveAs: true });
  return false;
}
async function colorDialog(which='primary'){
  const pending=dialog('Edit colors',colorDialogMarkup(state[which]));
  const controls=bindColorInputs($('#dialog form'),{basicColors:colors,customColors});
  let values;try{values=await pending;}finally{controls.dispose();}
  if(values){chooseColor(which,values.color);preferences.remember(values.color);customColors=[values.color,...controls.customColors.filter(c=>c!==values.color)].slice(0,10);localStorage.setItem('paint-colors',JSON.stringify(customColors));updateToolState();styleText();updatePendingStyle();}
}
async function resizeDialog(){
  commitText();const geometry=doc.getSelectionGeometry(),w=geometry?Math.round(geometry.frameWidth):doc.width,h=geometry?Math.round(geometry.frameHeight):doc.height;
  const pending=dialog('Resize and skew',`<fieldset><legend>Resize</legend><label>By<select name="unit" id="resize-unit"><option value="pixels">Pixels</option><option value="percent">Percentage</option></select></label><div class="two-columns"><label>Horizontal<input id="resize-width" name="width" type="number" min="1" max="${PAINT_LIMITS.maxDimension}" value="${w}" required></label><label>Vertical<input id="resize-height" name="height" type="number" min="1" max="${PAINT_LIMITS.maxDimension}" value="${h}" required></label></div><label class="check-label"><input id="aspect" type="checkbox" checked>Maintain aspect ratio</label><label class="check-label"><input name="scale" type="checkbox" checked>Scale image pixels</label></fieldset><fieldset><legend>Skew (degrees)</legend><div class="two-columns"><label>Horizontal<input name="skewX" type="number" min="-80" max="80" value="0"></label><label>Vertical<input name="skewY" type="number" min="-80" max="80" value="0"></label></div></fieldset>`);
  $('#resize-width').oninput=e=>{if($('#aspect').checked)$('#resize-height').value=Math.round(+e.target.value*($('#resize-unit').value==='pixels'?h/w:1));};$('#resize-height').oninput=e=>{if($('#aspect').checked)$('#resize-width').value=Math.round(+e.target.value*($('#resize-unit').value==='pixels'?w/h:1));};$('#resize-unit').onchange=e=>{$('#resize-width').value=e.target.value==='pixels'?w:100;$('#resize-height').value=e.target.value==='pixels'?h:100;};
  const v=await pending;if(v&&await doc.resize(Math.round(+v.width*(v.unit==='percent'?w/100:1)),Math.round(+v.height*(v.unit==='percent'?h/100:1)),{scale:!!v.scale,skewX:+v.skewX,skewY:+v.skewY,draw:offPage('Resizing the picture…')})!==false)fit();
}
// Draws a whole-picture edit of a large picture on a worker. The document keeps its old picture until that is done.
const offPage=message=>(job,surfaces)=>needsWorker(job,surfaces)?withProgress(message,signal=>redrawInBackground(job,surfaces,{signal})):null;
const rotate=degrees=>doc.rotate(degrees,{draw:offPage('Rotating the picture…')}),flip=horizontal=>doc.flip(horizontal,{draw:offPage('Flipping the picture…')});
const ui={doc,state,dialog,esc,toast};
const guides=perspective({doc,dialog,stage,point,zoom:()=>state.zoom,changed,safe,available:()=>activePointerId===null});
function turnView(value){if(activePointerId===null){documentView.turn.rotate(value);changed();}}
async function angleDialog(){
  const value=await dialog('Rotate view',`<label>Angle (degrees)<input type="number" required step="any" name="angle" value="${documentView.turn.angle}"></label><p class="hint">Hold Alt + Shift and drag left or right on the picture. The image and its saved orientation stay the same.</p>`,'Apply','Reset view');
  if(value)turnView(value.alternate?0:Number(value.angle));
}
const filterActions=createFilterActions(ui);
/** Put the open text or shape on the layer, as before any command. */
const settleDraft=()=>{if(activePointerId!==null&&!pendingShape)cancelPointerInteraction();commitText();finishPending();};
const sjPalette=setupPalette({ui,icon,render,safe,settleDraft});
// Picking changes Color 1 or Color 2 and nothing in the document, so there is no undo step. `lastPick` is the last pick that changed
// one of them: which it was, its color before and the one that was picked.
let lastPick=null;
const colorPick=createPickerLoupe({inUse:secondary=>swatchFill(colorSlot(secondary)),take:(color,secondary)=>{
  const slot=colorSlot(secondary),before=chosenColor(slot);
  if(color!==before.toLowerCase())lastPick={slot,before,picked:color};
  chooseColor(slot,color);preferences.remember(color);
}});
/** Gives the color of the picture pixel that shows at a place on screen, or of the one closest to it. `options` are those of doc.colorReader. */
function pictureColors(options){
  const read=doc.colorReader(options);
  return ({clientX,clientY})=>{
    const view=viewport.getBoundingClientRect(),left=view.left+viewport.clientLeft,top=view.top+viewport.clientTop,pixel=1/devicePixelRatio;
    const [x,y]=point({clientX:clamp(clientX,left,left+viewport.clientWidth-pixel),clientY:clamp(clientY,top,top+viewport.clientHeight-pixel)});
    return read(clamp(Math.floor(x),0,doc.width-1),clamp(Math.floor(y),0,doc.height-1));
  };
}
/** Put back the color from before the last pick, or the picked one if that is already done. Nothing happens while the pointer holds something. */
function swapPickedColor(){
  if(activePointerId!==null||reference.busy())return;
  if(!lastPick){toast('Pick a color from the picture first.');return;}
  const {slot,before,picked}=lastPick;
  chooseColor(slot,chosenColor(slot)===before?picked:before);updatePendingStyle();
}
// The reference picture is never part of the drawing.
const reference=createReferenceWindow({panel:$('#reference-panel'),open:()=>openImageFile({allowProjects:true}),isPicker:()=>state.tool==='picker'&&!sjPalette.picking(),colorPick,report});
const preferences=setupPreferences({state,brushes:BRUSHES,sjBrushes,extras:SJ_TOOLS,shapes:SHAPES,label,toast});
let customShortcuts=loadShortcuts();
$('#size').value=$('#size-number').value=state.size;
$('#tolerance').value=state.tolerance;
$('#tolerance-value').value=state.tolerance+'%';
if(state.tool==='text')void loadFonts();
const actions={
  'sj-palette':sjPalette.toggle,
  reference:()=>{const panel=$('#reference-panel');panel.hidden=!panel.hidden;sjPalette.panelsChanged();render();},
  'reference-open':()=>reference.choose(),'reference-fit':()=>reference.fit(),'reference-100':()=>reference.actual(),'reference-clear':()=>reference.clear(),
  'reset-viewports':()=>{sjPalette.resetPanels();render();toast('Panel layout reset.');},
  'selection-brush':()=>{
    if(!doc.selection){toast('Make a selection first.');return;}
    return openBrushEditor(selectionTip(doc.selectionCanvas()));
  },
  'remove-background':()=>removeBackground(doc),
  'object-select':async()=>{if(await selectObject(doc))activateTool('select');},
  // Magic select: pick an object, fill in the background behind it, and hand the object back as a movable selection.
  'magic-select':async()=>{
    if(!await selectObject(doc)||!doc.selection)return;
    activateTool('select');
    const cutout=doc.selectionCanvas(),{x,y}=doc.getSelectionGeometry().bounds;
    await generateImage(doc,'erase');
    // Applying the erase clears the selection. If it is still there, the erase was closed without applying.
    if(doc.selection)return;
    doc.pasteCanvas(cutout,{x:Math.round(x),y:Math.round(y)});
  },
  'ai-setup':showAiSetupUi,
  ...Object.fromEntries(Object.entries(releaseCapabilities.generation).map(([mode, value]) => [value.action, () => generateImage(doc, mode)])),
  new:async()=>{if(await canDiscard()){doc.newDocument();state.name='Untitled';state.project=false;state.format='png';fit();}},
  open:()=>withFileOperation(()=>openDocument(()=>openImageFile({allowProjects:true,remember:true}))),
  'open-project':()=>withFileOperation(()=>openDocument(openProjectFile)),
  save:()=>withFileOperation(saveCurrent),
  'save-as':()=>withFileOperation(saveAs),'save-project':()=>withFileOperation(()=>saveDocument(PROJECT.extension,state.name,{saveAs:true})),
  print:()=>{settleForOutput();return printCanvas(doc.composite());},
  undo:()=>{if(canvasResize.cancel()||cancelPointerInteraction())return;commitText();doc.undo();},redo:()=>{if(textEditor||canvasResize.cancel()||cancelPointerInteraction())return;doc.redo();},
  copy:async()=>{commitText();await copyShown(doc.selectionCanvas()||doc.composite({onlyActive:true}));toast('Copied image.');},
  'copy-all':async()=>{await copyCanvas(doc.composite());toast('Copied visible layers.');},
  cut:async()=>{commitText();finishPending();const target=doc.captureEditTarget();await copyShown(doc.selectionCanvas()||doc.composite({onlyActive:true}));if(!doc.matchesEditTarget(target)){toast('Image copied. The drawing changed, so nothing was cut.');return;}if(doc.selection)doc.deleteSelection();else doc.clear();toast('Cut image.');},
  paste:async()=>{commitText();finishPending();const target=doc.captureEditTarget();const c=ownCopy(await pasteImage());if(c){if(!doc.matchesEditTarget(target)){c.close?.();toast('Paste canceled because the drawing changed.');return;}await placePaste(c);}},
  'paste-from':async()=>{commitText();finishPending();const target=doc.captureEditTarget();const r=await openImageFile({oversize:true,picture:true});if(r){if(!doc.matchesEditTarget(target)){r.bitmap?.close();toast('Paste canceled because the drawing changed.');return;}await placePaste(r.canvas??r.bitmap);}},
  delete:()=>doc.selection?doc.deleteSelection():doc.clear(),'select-all':()=>{chooseTool('select');doc.setSelectionTransparency(state.transparentSelection,state.secondary);doc.selectAll();},deselect:()=>doc.deselect(),
  'delete-selection':()=>{if(doc.selection)doc.deleteSelection();},
  'invert-selection':()=>search('Invert selection',doc.invertSelectionSteps()),'invert-colors':()=>doc.invertColors({draw:offPage('Inverting the colors…')}),'transparent-selection':()=>{state.transparentSelection=!state.transparentSelection;doc.setSelectionTransparency(state.transparentSelection,state.secondary);toast(state.transparentSelection?'New selections ignore Color 2.':'New selections include every color.');},
  crop:()=>{doc.crop();fit();},resize:resizeDialog,
  'rotate-menu':e=>showMenu('rotate',e.currentTarget||e.target.closest('button')),'flip-menu':e=>showMenu('flip',e.currentTarget||e.target.closest('button')),
  'rotate-right':()=>rotate(90),'rotate-left':()=>rotate(-90),'rotate-180':()=>rotate(180),
  'rotate-custom':async()=>{const v=await dialog('Custom rotate','<label>Angle in degrees<input name="angle" type="number" min="-360" max="360" step=".1" value="0" required></label>');if(v)await rotate(+v.angle);},
  'flip-horizontal':()=>flip(true),'flip-vertical':()=>flip(false),
  layers:()=>{state.layers=!state.layers;$('#layers-panel').hidden=!state.layers;sjPalette.panelsChanged();render();},
  'sj-snap':()=>{state.sjSnap=!state.sjSnap;try{localStorage.setItem('sj-snap',state.sjSnap?'on':'off');}catch{}toast(state.sjSnap?'Snap shapes on. Hold still at the end of a stroke to clean it up.':'Snap shapes off');render();},
  'group-layer':()=>{commitText();finishPending();if(!doc.groupLayer())toast('This layer is already in a group. Move it up or down to take it out.');},
  'mask-add':()=>{commitText();finishPending();const selected=Boolean(doc.selection);if(doc.addLayerMask(doc.activeLayerId,{fromSelection:selected})){doc.maskEditing=!selected;toast(selected?'Mask added from the selection.':'Editing the mask: paint to hide, erase to show.');}},
  'mask-edit':()=>{commitText();finishPending();doc.maskEditing=!doc.maskEditing;if(doc.maskEditing)toast('Editing the mask: paint to hide, erase to show.');},
  'mask-invert':()=>{commitText();finishPending();doc.invertLayerMask();},
  'mask-apply':()=>{commitText();finishPending();doc.removeLayerMask(doc.activeLayerId,{apply:true});},
  'mask-delete':()=>{commitText();finishPending();doc.removeLayerMask();},
  ...Object.fromEntries(additionalPanes.map(([id])=>[id,()=>{
    const panel=document.getElementById(panelId(id));
    panel.hidden=!panel.hidden;
    sjPalette.panelsChanged();
    render();
  }])),
  history:()=>{state.history=!state.history;$('#history-panel').hidden=!state.history;sjPalette.panelsChanged();render();},
  'history-step':(_e,step)=>{if(canvasResize.cancel()||cancelPointerInteraction())return;commitText();doc.historyJump(step);},
  'add-layer':()=>doc.addLayer(),'delete-layer':()=>doc.deleteLayer(),'duplicate-layer':()=>doc.duplicateLayer(),'merge-layer':()=>doc.mergeDown(),'layer-up':()=>doc.moveLayer(doc.activeLayerId,1),'layer-down':()=>doc.moveLayer(doc.activeLayerId,-1),'rename-layer':()=>renameLayer(),
  'toggle-layer':()=>doc.setLayer(doc.activeLayerId,{visible:!doc.activeLayer.visible}),
  background:async()=>{const v=await dialog('Canvas background',`<label>Color<input type="color" name="color" value="${doc.background||'#ffffff'}"></label><label class="check-label"><input name="transparent" type="checkbox" ${!doc.background?'checked':''}>Transparent background</label>`);if(v)doc.setBackground(v.transparent?null:v.color);},
  'toggle-background':()=>doc.setBackground(doc.background?null:state.secondary),
  colors:()=>colorDialog(),primary:()=>colorDialog('primary'),secondary:()=>colorDialog('secondary'),
  'hide-panels':()=>panelsView.toggle(),
  'adjustment-layer':async()=>{const {adjustmentDialog}=await import('./layer-dialogs.js');return adjustmentDialog(doc,dialog);},
  'vector-lines':async()=>{const {lineDialog}=await import('./layer-dialogs.js');return lineDialog(doc,state,dialog);},
  'perspective-guides':guides.open,'rotate-view':angleDialog,'reset-view-angle':()=>turnView(0),
  'mirror-view':toggleMirror,
  'swap-color':swapPickedColor,'transparent-color':()=>chooseColor('primary','transparent'),
  'clone-source':()=>{if(state.tool!=='sj-brush'||!isClone(currentSjBrush()))chooseSjBrush(isClone(currentSjBrush())?state.sjBrush:'clone-soft');cloneSource.ask(!cloneSource.picking);updateToolState();},
  'quick-menu':()=>{if(activePointerId===null&&!canvasResize.candidate&&!reference.busy())quickMenu.open();},
  fullscreen:async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();},
  fit,'zoom-in':()=>setZoom(state.zoom*1.25),'zoom-out':()=>setZoom(state.zoom/1.25),'zoom-100':()=>setZoom(1),grid:()=>{state.grid=!state.grid;changed();},rulers:()=>{state.rulers=!state.rulers;changed();},'status-bar':()=>{state.statusBar=!state.statusBar;changed();},
  'filter-actions':filterActions.open,
  ...Object.fromEntries(EFFECTS.map(fx=>[`fx-${fx.id}`,()=>showEffect(fx,ui,filterActions.applied)])),
  'sj-bar':()=>{sjLayout={...sjLayout,visible:!sjLayout.visible};saveSjLayout(sjLayout);renderSjTools();},
  'pixel-scale':async()=>{
    commitText();finishPending();const target=doc.captureEditTarget();
    const v=await dialog('Pixel scale',`<p class="fx-target">Scales the whole picture by a whole number and keeps pixel edges hard.</p><label>Scale <select name="factor">${PIXEL_SCALES.map(([value,title])=>`<option value="${value}">${title}</option>`).join('')}</select></label>`,'Scale');
    if(!v)return;if(!doc.matchesEditTarget(target)){toast('Scale canceled because the drawing changed.');return;}
    const factor=Number(v.factor);if(!PIXEL_SCALES.some(([value])=>value===factor))return;
    if(await doc.resize(scaledSize(doc.width,factor),scaledSize(doc.height,factor),{scale:true,target:'document',smooth:false,draw:offPage('Scaling the picture…')})!==false)fit();
  },
  'ai-upscale':async()=>{commitText();finishPending();if(await aiUpscale(doc))fit();},
  'crunch-recorder':openCrunchRecorder,
  'palette-from-picture':sjPalette.picture,
  vectorize:()=>withFileOperation(openVectorize),
  'time-lapse':recordingOptions,'export-replay':()=>withFileOperation(exportReplay),
  'export-ico':()=>withFileOperation(async()=>{settleForOutput();const saved=await saveIcoFile(doc.composite(),state.name);if(saved)toast(`Exported ${saved.name}`);}),
  'export-psd':()=>withFileOperation(async()=>{settleForOutput();const saved=await savePsdFile(doc,state.name);if(saved)toast(`Exported ${saved.name}`);}),'export-ora':()=>withFileOperation(async()=>{settleForOutput();const target=doc.captureEditTarget(),losses=oraLosses(doc.layers,doc.background,doc.groups);
    if(losses.length){const choice=await dialog('Export OpenRaster file?',`<p>An OpenRaster file cannot keep everything in this drawing:</p><ul>${losses.map(line=>`<li>${esc(line)}</li>`).join('')}</ul><p>Save a .sjpaint project to keep it all. The drawing stays as it is.</p>`,'Export anyway');if(!choice)return;if(!doc.matchesEditTarget(target)){toast('Export canceled because the drawing changed.');return;}}
    const saved=await saveOraFile(doc,state.name);if(saved)toast(`Exported ${saved.name}`);}),'sj-brush-edit':openBrushEditor,
  'sj-customize':async()=>{
    const groups=SJ_GROUPS.map(group=>`<h3>${esc(group)}</h3>`+SJ_TOOLS.filter(t=>t.group===group).map(t=>`<div class="sj-choice" data-command="${t.tool?'tool:'+t.tool:t.action}"><span class="sj-pick-icon">${icon(t.icon,18)}</span><span>${esc(t.label)}</span><label><input type="checkbox" name="bar.${t.id}" aria-label="SJ bar: ${esc(t.label)}" ${sjLayout.bar.includes(t.id)?'checked':''}>SJ bar</label><label><input type="checkbox" name="quick.${t.id}" aria-label="Quick bar: ${esc(t.label)}" ${sjLayout.quick.includes(t.id)?'checked':''}>Quick bar</label></div>`).join('')).join('');
    const pending=dialog('Customize the SJ bar',`<p>The quick bar sits beside Save, Undo and Redo. All tools stay in the SJ Paint tools menu.</p><div class="sj-pick-layout"><label>Position<select name="position"><option value="top" ${sjLayout.position==='top'?'selected':''}>Under the ribbon</option><option value="left" ${sjLayout.position==='left'?'selected':''}>Left edge</option></select></label><label>Icon size<input type="range" name="size" min="${SJ_ICON_SIZE.min}" max="${SJ_ICON_SIZE.max}" value="${sjLayout.size}"><output id="sj-size-value">${sjLayout.size} px</output></label><label class="sj-pick-visible"><input type="checkbox" name="visible" ${sjLayout.visible?'checked':''}>Show the SJ bar</label><button type="button" id="sj-pick-reset">Reset shortcuts</button></div><div class="sj-pick">${groups}</div>`);
    const form=$('#dialog form'),before=sjLayout.size;
    form.querySelector('footer').prepend(form.querySelector('#sj-pick-reset'));
    installDiscovery(form,true).focus({preventScroll:true});
    // The slider resizes the real bar while it moves. Cancel puts the size back.
    form.elements.size.oninput=e=>{$('#sj-size-value').textContent=`${e.target.value} px`;document.body.style.setProperty('--sj-icon',`${e.target.value}px`);};
    form.querySelector('#sj-pick-reset').onclick=()=>{for(const t of SJ_TOOLS){form.elements[`bar.${t.id}`].checked=SJ_DEFAULT_BAR.includes(t.id);form.elements[`quick.${t.id}`].checked=false;}};
    const v=await pending;
    if(!v){document.body.style.setProperty('--sj-icon',`${before}px`);return;}
    sjLayout=normalizeSjLayout({visible:'visible' in v,position:v.position,size:v.size,bar:SJ_TOOLS.filter(t=>`bar.${t.id}` in v).map(t=>t.id),quick:SJ_TOOLS.filter(t=>`quick.${t.id}` in v).map(t=>t.id)});
    saveSjLayout(sjLayout);renderSjTools();
  },
  'custom-shortcuts':async()=>{
    const next=await editShortcuts({dialog,esc,icon,element:$('#dialog'),shortcuts:customShortcuts,targets:shortcutTargets(preferences.toolGroups,sjBrushes())});
    if(!next)return;
    customShortcuts=next;if(!saveShortcuts(next))toast('Could not save the shortcuts. They work until SJ Paint closes.');
  },
  collapse:()=>{document.body.classList.toggle('collapsed');$('.collapse-tools').textContent=document.body.classList.contains('collapsed')?'⌄':'⌃';},
  bold:()=>{state.bold=!state.bold;styleText();updateToolState();},italic:()=>{state.italic=!state.italic;styleText();updateToolState();},underline:()=>{state.underline=!state.underline;styleText();updateToolState();},strikethrough:()=>{state.strikethrough=!state.strikethrough;styleText();updateToolState();},'commit-text':commitText,
  properties:async()=>{if(await imageProperties({doc,fileInfo:currentFileInformation(),dialog,getDisplayMetrics:window.paintDesktop?.primaryDisplayMetrics,units:state.measurementUnits,onUnitsChange:units=>{state.measurementUnits=units;}}))fit();},
  'update-download':startUpdate,
  'update-dismiss':()=>{$('#update-notice').hidden=true;},
  'update-skip':()=>{const version=updateInfo?.version;if(version)localStorage.setItem('sj-update-dismissed',version);$('#update-notice').hidden=true;refreshUpdateButton();},
  'update-open':openUpdateDialog,
  'check-for-updates':checkForUpdatesFromMenu,
  about:()=>{
    const checks=Boolean(window.paintDesktop?.checkForUpdate);
    const pending=dialog(PROJECT.shortName,`<div class="about-paint"><img src="${appLogo}" width="84" height="84" alt=""><p>Version ${VERSION}</p><p>SJ Paint is a Stack-Junkie.com project</p></div>${checks?'<div class="about-update"><button type="button" id="about-check">Check for updates</button><span id="about-update-result" role="status"></span><button type="button" id="about-update-open" class="accent" hidden>See the update</button></div>':''}`,'Close',null,null);
    if(checks){
      const check=$('#about-check'),out=$('#about-update-result'),open=$('#about-update-open');
      open.onclick=safe(openUpdateDialog);
      check.onclick=safe(async()=>{
        check.disabled=true;open.hidden=true;out.textContent='Checking…';
        const found=await checkForUpdates({manual:true});
        check.disabled=false;
        if(!out.isConnected)return;
        out.textContent=updateMessage(found);
        open.hidden=!(found?.available&&!found.storeManaged);
      });
    }
    return pending;
  },
  settings:async()=>{const storeUpdates=await window.paintDesktop?.updateManagedByStore?.();const pending=dialog('Settings',`<label>App theme<select name="theme"><option value="system" ${state.theme==='system'?'selected':''}>System</option><option value="dark" ${state.theme==='dark'?'selected':''}>Dark</option><option value="light" ${state.theme==='light'?'selected':''}>Light</option></select></label>${preferencesMarkup}${penMarkup}<label class="settings-check"><input type="checkbox" name="panels-button" ${panelsView.button()?'checked':''}>Show a button to bring the panels back while they are hidden</label>${recoveryOptions()}<p>${PROJECT.productName} (${PROJECT.shortName})<br>Version ${VERSION}</p><p class="hint">An independent editor for Windows and Linux, built toward Microsoft Paint parity before adding its own features. Projects use .${PROJECT.extension}; older .linuxpaint projects remain readable. Paint .paint projects support full-canvas visible layers; unsupported variants are rejected. Cloud AI services are not connected.</p>${storeUpdates?'<p class="hint" id="update-store-note">The store updates this app.</p>':window.paintDesktop?.checkForUpdate?`<label class="settings-check"><input type="checkbox" name="updates" ${updateCheckOn()?'checked':''}>Check for newer versions automatically</label><div class="settings-update"><button type="button" id="update-check-now">Check now</button><span id="update-check-result" role="status"></span><button type="button" id="update-get" class="accent" hidden>Download</button></div>`:''}`);
    if(recovery)$('#review-recovery').onclick=()=>{ $('#dialog-cancel').click(); void recoveryDialog(); };
    const savePen=configurePen($('#dialog form'),pen,currentSjBrush());
    const savePreferences=preferences.configure($('#dialog form'));
    const now=$('#update-check-now');
    if(now){
      $('#update-get').onclick=safe(startUpdate);
      if(downloadingUpdate)updateStatus($('#update-text').textContent,true);
      now.onclick=safe(async()=>{
        now.disabled=true;
        const out=$('#update-check-result');
        out.textContent='Checking…';
        $('#update-get').hidden=true;
        const found=await checkForUpdates({manual:true});
        now.disabled=false;
        if(!out.isConnected||downloadingUpdate)return;
        out.textContent=updateMessage(found);
        $('#update-get').textContent=found?.canInstall?'Update and restart':'Download';
        $('#update-get').hidden=!found?.canDownload;
      });
    }
    const v=await pending;if(v&&!storeUpdates&&window.paintDesktop?.checkForUpdate){if('updates' in v)localStorage.removeItem('sj-update-check');else{localStorage.setItem('sj-update-check','off');if(!downloadingUpdate)$('#update-notice').hidden=true;}}
    if(v&&!storeUpdates)scheduleUpdateChecks();
    savePreferences(v);
    if(v&&!savePen())toast('Pen settings will last until SJ Paint closes.');
    if(v){const on='panels-button' in v;if(on!==panelsView.button()){panelsView.setButton(on);if(!savePanelsButton(on))toast('Could not save the setting. It lasts until SJ Paint closes.');}}
    if(v&&recovery)recovery.setEnabled('recovery' in v);
    if(v&&['system','dark','light'].includes(v.theme)){state.theme=v.theme;applyTheme();if(v.theme==='system')localStorage.removeItem('paint-theme');else localStorage.setItem('paint-theme',v.theme);}},
};
// The SJ menu lists every SJ Paint tool by group, whatever the SJ bar shows.
const sjMenuEntries=()=>[...SJ_GROUPS.flatMap(group=>[['',group],...SJ_TOOLS.filter(t=>t.group===group).map(t=>[t.label,t.tool?`tool:${t.tool}`:t.action,'',t.icon])]),['','SJ bar'],['Show the SJ bar','sj-bar'],['Customize the SJ bar','sj-customize'],['','Workspace'],['Reset viewports to default','reset-viewports']];
// Serialized Paint menu order; labels and preview choices share this inventory.
const shapeStyles=[['none','No'],['solid','Solid'],['crayon','Crayon'],['marker','Marker'],['oil','Oil brush'],['natural-pencil','Natural pencil'],['watercolor','Watercolor brush']];
const styleMenuEntries=kind=>shapeStyles.map(([value,title])=>[value==='none'||value==='solid'?`${title} ${kind==='outline'?'outline':'fill'}`:title,`${kind}:${value}`]);
const menus={
  ai:[['Remove background','remove-background'],['Object select','object-select'],null,...Object.values(releaseCapabilities.generation).map(value=>[value.title,value.action]),null,['Set up local AI','ai-setup']],
  outline:styleMenuEntries('outline'),fillStyle:styleMenuEntries('fillStyle'),
  file:[['New','new','Ctrl+N'],['Open','open','Ctrl+O'],['Open project','open-project'],['Recent','recent'],['Import to canvas','paste-from'],null,['Save','save','Ctrl+S'],['Save as','save-as','F12'],['Save as project','save-project'],['Export time-lapse','export-replay'],null,['Print','print','Ctrl+P'],['Image properties','properties','Ctrl+E'],null,['Check for updates','check-for-updates'],['About SJ Paint','about']],
  edit:[['Undo','undo','Ctrl+Z'],['Redo','redo','Ctrl+Y'],null,['Cut','cut','Ctrl+X'],['Copy','copy','Ctrl+C'],['Copy visible layers','copy-all','Ctrl+Shift+C'],['Paste','paste','Ctrl+V'],['Paste from file','paste-from'],null,['Select all','select-all','Ctrl+A'],['Delete','delete','Delete'],['Invert colors','invert-colors','Ctrl+I']],
  view:[['Zoom in','zoom-in','Ctrl+PageUp'],['Zoom out','zoom-out','Ctrl+PageDown'],['100%','zoom-100'],['Fit to window','fit','Ctrl+1'],['Full screen','fullscreen','F11'],null,['Gridlines','grid'],['Rulers','rulers'],['Status bar','status-bar'],['Layers','layers'],['Collapse toolbar','collapse','Ctrl+F1'],null,['','SJ Paint tools','sj'],['Hide panels','hide-panels'],['Mirror view','mirror-view']],
  selection:[['Rectangle','tool:select'],['Free-form','tool:lasso'],['Object select','object-select'],null,['Select all','select-all','Ctrl+A'],['Invert selection','invert-selection','Ctrl+Shift+I'],['Transparent selection','transparent-selection'],['Delete','delete-selection','Delete']],
  rotate:[['Rotate right 90°','rotate-right'],['Rotate left 90°','rotate-left'],['Rotate 180°','rotate-180'],['Custom rotate','rotate-custom']],
  flip:[['Flip horizontal','flip-horizontal'],['Flip vertical','flip-vertical']],
};
// These commands change presentation or pending style, so the shape stays editable.
const pendingCommands=new Set(['rotate-view','reset-view-angle',...additionalPanes.map(([id])=>id),'history','reset-viewports','sj-palette','reference','reference-open','reference-fit','reference-100','reference-clear','palette-from-picture','selection-brush','update-download','update-dismiss','update-skip','update-open','check-for-updates','undo','redo','colors','primary','secondary','bold','italic','underline','strikethrough','layers','fullscreen','hide-panels','mirror-view','swap-color','transparent-color','clone-source','quick-menu','fit','zoom-in','zoom-out','zoom-100','grid','rulers','status-bar','sj-bar','sj-customize','custom-shortcuts','collapse','settings','about','rotate-menu','flip-menu']);
// The notice and Settings share one transfer. Closing Settings leaves it visible. The notice shows
// progress and results only; the Update available button is what says a newer version exists.
let downloadingUpdate=false,updateInfo=null,storeManagedUpdates=false,updateTimer=null;
const UPDATE_INTERVAL=4*60*60*1000;
const UPDATE_CHECK_FAILED='The check did not work. Check your connection and try again.';
function updateMessage(found){
  if(!found)return UPDATE_CHECK_FAILED;
  if(found.storeManaged)return 'The store updates this app.';
  if(!found.available)return `SJ Paint ${found.current} is up to date.`;
  return found.canDownload?`Version ${found.version} is available. You have ${found.current}.`:`Version ${found.version} is available. No verified package for this system yet.`;
}
const skippedUpdate=()=>localStorage.getItem('sj-update-dismissed');
function refreshUpdateButton(){
  const button=$('#update-available'),info=updateInfo,show=Boolean(info?.available&&!info.storeManaged&&info.version!==skippedUpdate());
  button.hidden=!show;
  if(show){const label=`Update available: ${PROJECT.shortName} ${info.version}`;button.title=label;button.setAttribute('aria-label',label);}
}
function updateStatus(message,canDownload){
  $('#update-text').textContent=message;
  const result=$('#update-check-result');
  if(result)result.textContent=message;
  const check=$('#update-check-now');
  if(check)check.disabled=downloadingUpdate;
  for(const button of document.querySelectorAll('[data-action="update-download"],#update-get')){
    button.hidden=!canDownload;
    button.textContent=downloadingUpdate?'Cancel':updateInfo?.canInstall?'Update and restart':'Download';
  }
  $('[data-action="update-dismiss"]').hidden=downloadingUpdate;
}
async function startUpdate(){
  const bridge=window.paintDesktop;
  if(downloadingUpdate)return bridge.cancelUpdate();
  const info=updateInfo;
  if(!info?.available)return;
  // Only the desktop app decides what to fetch, where to put it and whether to run it.
  const install=Boolean(info.canInstall&&bridge.installUpdate),version=info.version;
  downloadingUpdate=true;
  $('#update-notice').hidden=false;
  updateStatus(install?`Downloading SJ Paint ${version}… 0%`:'Choose an update package.',true);
  const unsubscribe=bridge.onUpdateProgress(percent=>{
    const closing=install&&percent>=100;
    updateStatus(closing?`Closing SJ Paint to install ${version}…`:`Downloading SJ Paint ${version}… ${percent}%`,!closing);
  });
  let result;
  try{result=await(install?bridge.installUpdate():bridge.downloadUpdate());}catch{result='failed';}
  finally{unsubscribe();downloadingUpdate=false;}
  if(result==='saved')updateStatus('Verified and saved in Downloads. Save your work, close SJ Paint, then install or extract the package you chose.',false);
  else if(result==='canceled')updateStatus(`Update canceled. Version ${version} is available.`,true);
  else updateStatus(install?'Could not download, verify or start the update. Try again.':'Could not download or verify the update. Try again.',true);
}
const updateCheckOn=()=>localStorage.getItem('sj-update-check')!=='off';
async function promptForUpdate(found,{startup=false}={}){
  // A slow startup check must not replace an open dialog or interrupt a stroke.
  if(startup&&(activeDialog||document.querySelector('dialog[open]')||fileOperation||menuAnchor||quickMenu.isOpen()||
    activePointerId!==null||textEditor||pendingShape||curve||polygon.length))return;
  const how=found.canInstall?'SJ Paint will download and verify the update, ask about any unsaved drawing, then close, install it and open the new version.':
    found.canDownload?'Download and verify the update now. It is saved in Downloads, and SJ Paint tells you what to do next.':'No verified package is available for this system yet.';
  const body=`<div class="update-prompt">SJ Paint ${esc(found.version)} is available. You have ${esc(found.current)}.<p class="hint">${how}</p></div>`;
  const choice=found.canDownload?await dialog('SJ Paint update available',body,found.canInstall?'Update and restart':'Download update','Skip this version','Remind me later'):
    await dialog('SJ Paint update available',body,'Close','Skip this version',null);
  if(choice?.alternate)actions['update-skip']();
  else if(choice&&found.canDownload)await startUpdate();
}
// The Update available button and the File menu result both open the same dialog.
async function openUpdateDialog(){
  const found=updateInfo;
  if(!found?.available)return;
  if(downloadingUpdate){$('#update-notice').hidden=false;return;}
  await promptForUpdate(found);
}
async function checkForUpdates({manual=false,startup=false,automatic=false}={}){
  const bridge=window.paintDesktop;
  if(!bridge?.checkForUpdate)return null;
  if(downloadingUpdate)return updateInfo;
  let found;
  try{found=await bridge.checkForUpdate();}catch{return null;}
  if(downloadingUpdate)return updateInfo;
  if(!found||typeof found.version!=='string'||!/^\d+\.\d+\.\d+$/.test(found.version))return null;
  if(found.storeManaged)return found;
  if((startup||automatic)&&!updateCheckOn())return found;
  updateInfo=found;
  // Asking by hand shows a skipped version again.
  if(manual&&found.available&&skippedUpdate()===found.version)localStorage.removeItem('sj-update-dismissed');
  refreshUpdateButton();
  // Only the startup check may open a dialog.
  if(startup&&found.available&&found.canDownload&&skippedUpdate()!==found.version)await promptForUpdate(found,{startup:true});
  return found;
}
async function checkForUpdatesFromMenu(){
  if(!window.paintDesktop?.checkForUpdate){await dialog('Check for updates','Updates are checked in the desktop app.','OK',null,null);return;}
  toast('Checking for updates…');
  const found=await checkForUpdates({manual:true});
  $('#toast').hidden=true;
  if(found?.available&&!found.storeManaged)await openUpdateDialog();
  else await dialog('Check for updates',esc(updateMessage(found)),'OK',null,null);
}
// One timer. It is set again only after a check finishes, so a long sleep never queues several checks.
function scheduleUpdateChecks(){
  clearTimeout(updateTimer);updateTimer=null;
  if(storeManagedUpdates||!updateCheckOn()||!window.paintDesktop?.checkForUpdate)return;
  updateTimer=setTimeout(async()=>{updateTimer=null;await safe(()=>checkForUpdates({automatic:true}))();scheduleUpdateChecks();},UPDATE_INTERVAL);
}
// Crunch recorder: record the microphone, play it back crushed with a visualizer, and stamp the sound's shape on the picture.
async function openCrunchRecorder(){
  const shapes=CRUNCH_SHAPES.map(([id,title])=>`<option value="${id}">${title}</option>`).join('');
  const pending=dialog('Crunch recorder',`<p class="fx-target">Record a sound, then play it back crunched. Stamp puts the shape of the sound on the picture as a pasted selection you can move and resize.</p><div class="fx-preview"><canvas id="crunch-view" width="560" height="150" aria-label="Sound shape"></canvas></div><div class="crunch-row"><button type="button" id="crunch-record">${icon('crunch',16)}<span>Record</span></button><button type="button" id="crunch-play" disabled>Play</button><button type="button" id="crunch-save" disabled>Save audio</button><span id="crunch-status" role="status">Nothing recorded yet.</span></div><div class="fx-controls"><label>Crunch<span class="fx-slider"><input type="range" id="crunch-amount" min="0" max="100" value="70"><output id="crunch-amount-value">70</output></span></label><label>Shape<select id="crunch-shape">${shapes}</select></label></div>`,'Stamp on picture');
  const form=$('#dialog form'),view=$('#crunch-view'),status=$('#crunch-status'),stamp=form.querySelector('button[type=submit]'),record=$('#crunch-record'),play=$('#crunch-play'),save=$('#crunch-save'),amount=$('#crunch-amount'),shape=$('#crunch-shape');
  const disposePreview=bindPreview(view.closest('.fx-preview'));
  const ink=toHex(getComputedStyle(view).color),paper=view.getContext('2d');
  stamp.disabled=true;
  let audio=null,stream=null,recorder=null,analyser=null,source=null,raw=null,rate=0,crushed=null,timer=0,frame=0,closed=false;
  const context=()=>audio??=new AudioContext();
  const draw=()=>{paper.clearRect(0,0,view.width,view.height);if(crushed)drawPeaks(paper,waveformPeaks(crushed,140),{shape:shape.value,color:ink,width:view.width,height:view.height});};
  // While recording or playing, the view shows the live spectrum instead of the whole sound.
  const live=()=>{if(closed||!analyser)return;const bins=new Uint8Array(analyser.frequencyBinCount);analyser.getByteFrequencyData(bins);paper.clearRect(0,0,view.width,view.height);
    drawPeaks(paper,Float32Array.from({length:70},(_,i)=>bins[Math.floor(i*bins.length*.6/70)]/255),{shape:shape.value,color:ink,width:view.width,height:view.height});frame=requestAnimationFrame(live);};
  const watch=node=>{analyser=context().createAnalyser();analyser.fftSize=512;node.connect(analyser);cancelAnimationFrame(frame);live();};
  const quiet=()=>{cancelAnimationFrame(frame);analyser=null;if(source){source.onended=null;try{source.stop();}catch{}source=null;}play.textContent='Play';};
  const recrush=()=>{if(!raw)return;crushed=crunch(raw,rate,Number(amount.value));if(!analyser)draw();};
  const ready=()=>{recrush();play.disabled=save.disabled=stamp.disabled=!raw;};
  const stopRecording=()=>{clearTimeout(timer);if(recorder?.state==='recording')recorder.stop();};
  record.onclick=safe(async()=>{
    if(recorder?.state==='recording'){stopRecording();return;}
    quiet();
    try{stream=await navigator.mediaDevices.getUserMedia({audio:true});}
    catch(error){status.textContent=error?.name==='NotFoundError'?'No microphone was found.':'The microphone could not be used. Check that a microphone is connected and allowed for this app.';return;}
    if(closed){for(const track of stream.getTracks())track.stop();return;}
    const chunks=[];recorder=new MediaRecorder(stream);
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onstop=safe(async()=>{
      for(const track of stream.getTracks())track.stop();
      cancelAnimationFrame(frame);analyser=null;record.querySelector('span').textContent='Record';
      if(closed)return;
      try{const decoded=await context().decodeAudioData(await new Blob(chunks,{type:recorder.mimeType}).arrayBuffer());rate=decoded.sampleRate;raw=decoded.getChannelData(0).slice(0,Math.floor(rate*CRUNCH_LIMITS.maxSeconds));}
      catch{status.textContent='That recording could not be read. Try again.';return;}
      status.textContent=`Recorded ${(raw.length/rate).toFixed(1)} seconds.`;ready();
    });
    watch(context().createMediaStreamSource(stream));recorder.start();
    record.querySelector('span').textContent='Stop';status.textContent=`Recording. It stops after ${CRUNCH_LIMITS.maxSeconds} seconds.`;
    timer=setTimeout(stopRecording,CRUNCH_LIMITS.maxSeconds*1000);
  });
  play.onclick=()=>{
    if(source){quiet();draw();return;}
    if(!crushed)return;
    const buffer=context().createBuffer(1,crushed.length,rate);buffer.copyToChannel(crushed,0);
    source=context().createBufferSource();source.buffer=buffer;source.connect(context().destination);watch(source);
    source.onended=()=>{quiet();draw();};source.start();play.textContent='Stop';
  };
  amount.oninput=()=>{$('#crunch-amount-value').textContent=amount.value;recrush();};
  shape.onchange=()=>{if(!analyser)draw();};
  save.onclick=safe(async()=>{if(!crushed)return;const saved=await saveWavFile(encodeWav(crushed,rate),'Crunch recording');if(saved)status.textContent=`Saved ${saved.name}.`;});
  draw();
  const result=await pending;
  disposePreview();closed=true;stopRecording();quiet();if(stream)for(const track of stream.getTracks())track.stop();
  const picture=result&&crushed?{samples:crushed,shape:shape.value}:null;
  if(audio)void audio.close();
  if(!picture)return;
  const width=Math.max(64,Math.min(CRUNCH_LIMITS.stampWidth,Math.round(doc.width*.8))),height=Math.max(24,Math.min(Math.round(width/3.5),doc.height)),canvas=createCanvas(width,height);
  drawPeaks(canvas.getContext('2d'),waveformPeaks(picture.samples,Math.max(16,Math.round(width/8))),{shape:picture.shape,color:state.primary,width,height});
  await placePaste(canvas);
}
const toHex=css=>{const m=String(css).match(/\d+(\.\d+)?/g)||[0,0,0];return '#'+m.slice(0,3).map(v=>Math.round(Number(v)).toString(16).padStart(2,'0')).join('');};
async function openBrushEditor(mask=null){
  const start=typeof mask==='string'?normalizeBrush({mask,label:'Selection',spacing:108,turn:'follow'}):currentSjBrush(),custom=start.group==='Custom';
  const controls=BRUSH_FIELDS.map(f=>f.options?`<label>${esc(f.label)}<select name="${f.name}">${f.options.map(([value,title])=>`<option value="${value}"${value===start[f.name]?' selected':''}>${esc(title)}</option>`).join('')}</select></label>`:
    `<label>${esc(f.label)}<span class="fx-slider"><input type="range" name="${f.name}" min="${f.min}" max="${f.max}" value="${start[f.name]}"><input type="number" data-for="${f.name}" min="${f.min}" max="${f.max}" value="${start[f.name]}" aria-label="${esc(f.label)} value"></span></label>`).join('');
  const pending=dialog('Edit brush',`<p class="fx-target">${start.mask?'This brush uses the selection as its tip. ':''}Starts from ${esc(start.label)}. ${custom?'Save changes this brush.':'Save adds a new brush under Custom.'}</p><div class="fx-preview"><canvas id="brush-sample" width="560" height="110"></canvas></div><label class="brush-name">Name<input name="label" maxlength="40" value="${esc(custom?start.label:start.label+' copy')}" required></label><div class="fx-controls">${controls}</div><button type="button" id="fx-reset">Reset</button>`,'Save brush',custom?'Delete brush':null);
  const form=$('#dialog form'),sample=$('#brush-sample'),ink=toHex(getComputedStyle(sample).color);
  const disposePreview=bindPreview(sample.closest('.fx-preview'));
  const read=()=>normalizeBrush({...Object.fromEntries(BRUSH_FIELDS.map(f=>[f.name,form.elements[f.name].value])),mask:start.mask,id:start.id,label:form.elements.label.value.trim()||start.label});
  // A setting that changes nothing for the chosen effect, or for a brush made from a selection, stays out of the way.
  const showSettings=()=>{for(const f of BRUSH_FIELDS)form.elements[f.name].closest('label').hidden=!settingApplies(f.name,form.elements.effect.value)||Boolean(start.mask)&&['tip','secondTip','sequence'].includes(f.name);
    for(const option of form.elements.textureLock.options)option.hidden=option.disabled=!placeApplies(option.value,form.elements.effect.value);
    if(form.elements.textureLock.selectedOptions[0]?.disabled)form.elements.textureLock.value='pass';};
  const draw=()=>{showSettings();const c=sample.getContext('2d');c.clearRect(0,0,sample.width,sample.height);drawBrushSample(c,read(),{color:ink,size:Math.max(12,Math.min(40,state.size))});};
  draw();
  form.addEventListener('input',e=>{const t=e.target;if(t.dataset.for)form.elements[t.dataset.for].value=t.value;else if(t.type==='range')form.querySelector(`[data-for="${t.name}"]`).value=t.value;
    draw();});form.addEventListener('change',draw);
  $('#fx-reset').onclick=()=>{for(const f of BRUSH_FIELDS){form.elements[f.name].value=start[f.name];const n=form.querySelector(`[data-for="${f.name}"]`);if(n)n.value=start[f.name];}draw();};
  const result=await pending;disposePreview();
  if(!result)return;
  if(result.alternate===true){customBrushes=customBrushes.filter(b=>b.id!==start.id);state.sjBrush=DEFAULT_SJ_BRUSH;}
  else{
    const brush={...normalizeBrush({...result,mask:start.mask,id:start.id}),group:'Custom',label:String(result.label).trim().slice(0,40)||start.label};
    if(custom)customBrushes=customBrushes.map(b=>b.id===start.id?brush:b);
    else{
      if(customBrushes.length>=100){toast('Delete a custom brush before adding another.');return;}
      // An id a shortcut still names stays retired, so the shortcut of a deleted brush cannot pick up a new one.
      const used=[...customBrushes.map(b=>b.id),...customShortcuts.map(row=>row.target.replace('sjbrush:',''))].map(id=>Number(/^custom-(\d+)$/.exec(id)?.[1]??0));
      brush.id=`custom-${Math.max(0,...used)+1}`;customBrushes=[...customBrushes,brush];
    }
    state.sjBrush=brush.id;
  }
  try { saveCustomBrushes(customBrushes); }
  catch { customBrushes=loadCustomBrushes();state.sjBrush=start.id;toast('Could not save the brush. Check available storage.'); }
  if(typeof mask==='string')chooseTool('sj-brush');
  updateToolState();
}
async function openVectorize(){
  const {VECTORIZE_PARAMS,traceSvg}=await import('./sj-vectorize.js');
  const target=doc.captureEditTarget(),canvas=doc.selection?doc.selectionCanvas():doc.composite();
  const source=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height);
  // Tracing every change at full size would stall on large pictures, so the preview traces a reduced copy.
  const scale=Math.min(1,600/source.width,440/source.height),pw=Math.max(1,Math.round(source.width*scale)),ph=Math.max(1,Math.round(source.height*scale));
  const small=createCanvas(pw,ph),sc=small.getContext('2d',{willReadFrequently:true});sc.drawImage(canvas,0,0,pw,ph);
  const base=sc.getImageData(0,0,pw,ph);
  const controls=VECTORIZE_PARAMS.map(p=>`<label>${esc(p.label)}<span class="fx-slider"><input type="range" name="${p.name}" min="${p.min}" max="${p.max}" value="${p.value}"><input type="number" data-for="${p.name}" min="${p.min}" max="${p.max}" value="${p.value}" aria-label="${esc(p.label)} value"></span></label>`).join('');
  const pending=dialog('Vectorize to SVG',`<p class="fx-target">${doc.selection?'Traces the selection.':'Traces the whole picture.'}${scale<1?' The preview is traced from a smaller copy.':''}</p><div class="fx-preview"><figure><canvas id="fx-before" width="${pw}" height="${ph}"></canvas><figcaption>Before</figcaption></figure><figure><img id="vector-after" alt="Traced preview" width="${pw}" height="${ph}"><figcaption id="vector-count">After</figcaption></figure></div><div class="fx-controls">${controls}</div><button type="button" id="fx-reset">Reset</button>`,'Save SVG');
  const form=$('#dialog form');
  const read=()=>Object.fromEntries(VECTORIZE_PARAMS.map(p=>[p.name,Math.max(p.min,Math.min(p.max,Number(form.elements[p.name].value)||0))]));
  let latest;const draw=()=>{latest=read();const svg=traceSvg(base,{...latest,specks:Math.round(latest.specks*scale)});$('#vector-after').src=`data:image/svg+xml,${encodeURIComponent(svg)}`;$('#vector-count').textContent=`After, ${(svg.match(/<path /g)||[]).length} shapes`;};
  $('#fx-before').getContext('2d').drawImage(canvas,0,0,pw,ph);draw();
  form.addEventListener('input',e=>{const t=e.target;if(t.dataset.for)form.elements[t.dataset.for].value=t.value;else if(t.type==='range')form.querySelector(`[data-for="${t.name}"]`).value=t.value;});form.addEventListener('change',draw);
  $('#fx-reset').onclick=()=>{for(const p of VECTORIZE_PARAMS){form.elements[p.name].value=p.value;form.querySelector(`[data-for="${p.name}"]`).value=p.value;}draw();};
  const disposePreview=bindPreview(form.querySelector('.fx-preview'));
  if(!await pending.finally(disposePreview))return;
  if(!doc.matchesEditTarget(target)){toast('Vectorize canceled because the drawing changed.');return;}
  const receipt=await saveSvgFile(traceSvg(source,latest),state.name);
  if(receipt)toast(`Saved ${receipt.name}.`);
}
async function executeAction(name,event){
  if(!pendingCommands.has(name))settleDraft();
  return actions[name]?.(event);
}
// The Brush library popup. Pixel pen is listed with the pixel brushes but stays its own tool.
const brushPreviews=createBrushPreviews({color:()=>toHex(getComputedStyle($('#menu')).color)});
const brushLibrary=createBrushLibrary({menu:$('#menu'),brushes:sjBrushes,currentId:()=>state.sjBrush,penActive:()=>state.tool==='pixel-pen',previews:brushPreviews,onFavorites:()=>catalogs.update()});
// The quick menu and the Brush library are never open together, so they share the previews.
const quickMenu=createQuickMenu({previews:brushPreviews,viewport,canvas:overlay,content:()=>({
  ...brushLibrary.quick(QUICK_BRUSHES),brush:state.tool==='sj-brush'?state.sjBrush:null,colors:preferences.recent(),
  commands:[{command:'zoom-out',label:'Zoom out',icon:'minus'},{command:'zoom-in',label:'Zoom in',icon:'plus'},{command:'zoom-100',label:'Zoom to 100%',text:'100%'},{command:'fit',label:'Fit to window',icon:'fit'},
    {command:'mirror-view',label:'Mirror view',icon:'mirror-view',checked:documentView.mirrored},panelsView.hidden()?{command:'hide-panels',label:'Show panels',icon:'show-panels'}:{command:'hide-panels',label:'Hide panels',icon:'hide-panels'},
    {command:'swap-color',label:COMMAND_TARGETS['command:swap-color'],icon:'swap-color'}]})});
for (const strip of [$('#sj-quick'), $('#sj-bar-items'), $('.toolbar')]) {
  strip.addEventListener('wheel', e => {
    if (e.ctrlKey || e.shiftKey || e.deltaX || strip.scrollWidth <= strip.clientWidth) return;
    if (strip.closest('#sj-side')) return;
    e.preventDefault();
    strip.scrollLeft += e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
  }, { passive: false });
}
// The SJ part of the Outline menu: the brushes that lay down paint, by family, with custom brushes last.
function sjOutlineEntries(){
  const brushes=sjBrushes().filter(b=>!changesPaint(b)),groups=[...BRUSH_FAMILIES.map(family=>[family,brushes.filter(b=>brushKind(b)?.family===family)]),['Custom',brushes.filter(b=>!brushKind(b))]];
  return [['','SJ brushes','sj'],...groups.filter(([,list])=>list.length).flatMap(([title,list])=>[['',title],...list.map(b=>[b.label,'outline:sj-'+b.id])])];
}
// The menu is built again each time it opens, so this keeps far fewer pixels than the library.
const outlinePreviews=createBrushPreviews({color:()=>toHex(getComputedStyle($('#menu')).color),shape:true,budget:16*2**20});
function showMenu(name,anchor){
  commitText();const m=$('#menu');if(!m.hidden&&menuAnchor===anchor){closeMenu();return;}closeSubmenu();if(menuAnchor)menuAnchor.setAttribute('aria-expanded','false');menuAnchor=anchor;anchor.setAttribute('aria-expanded','true');
  const entries=name==='brushes'?BRUSHES.filter(b=>b.id!=='pencil').map(b=>[b.label,'tool:'+b.id]):name==='sj-brushes'?[]:name==='outline'?[...menus.outline,...sjOutlineEntries()]:name==='sj'?sjMenuEntries():menus[name];
  m.classList.toggle('brush-lib',name==='sj-brushes');m.classList.toggle('menu-outline',name==='outline');m.classList.toggle('menu-sj',name==='sj');
  const toggleStates={...Object.fromEntries(additionalPanes.map(([id])=>[id,!document.getElementById(panelId(id)).hidden])),'mirror-view':documentView.mirrored,'transparent-selection':state.transparentSelection,grid:state.grid,rulers:state.rulers,'status-bar':state.statusBar,'sj-bar':sjLayout.visible,'sj-snap':state.sjSnap,history:name==='sj'?state.history:undefined,reference:name==='sj'?!$('#reference-panel').hidden:undefined,'sj-palette':!$('#sj-palette').hidden};
  m.innerHTML=entries.map(item=>{
    if(!item)return '<hr role="separator">';
    if(!item[0])return `<div class="menu-heading" role="presentation">${item[2]==='sj'?'<span class="sj-badge" title="SJ Paint tools">SJ</span>':''}${esc(item[1])}</div>`;
    if(item[1]==='recent')return `<button type="button" role="menuitem" data-submenu="recent" aria-haspopup="menu" aria-expanded="false" aria-controls="submenu"${recentFiles.length?'':' disabled'}><span>${esc(item[0])}</span><span class="menu-arrow" aria-hidden="true">\u203a</span></button>`;
    const [title,command,shortcut,glyph]=item,tool=command.startsWith('tool:')?command.slice(5):null;
    const shapeStyle=name==='outline'||name==='fillStyle';
    const sjBrush=command.startsWith('sjbrush:');
    const checked=tool?state.tool===tool:sjBrush?state.sjBrush===command.slice(8):shapeStyle?state[name]===command.slice(name.length+1):(toggleStates[command]??null);
    const role=tool||shapeStyle||sjBrush?'menuitemradio':checked!==null?'menuitemcheckbox':'menuitem';
    const disabled=command==='delete-selection'&&!doc.selection;
    return `<button type="button" role="${role}" data-command="${command}"${command.startsWith('outline:sj-')?' class="sj-outline"':''}${checked!==null?` aria-checked="${checked}"`:''}${disabled?' disabled':''}><span>${checked!==null?icon('check',14):''}${glyph?`<span class="menu-glyph">${icon(glyph,16)}</span>`:''}${esc(title)}</span>${shapeStyle?'<canvas class="shape-style-preview" width="80" height="40" aria-hidden="true"></canvas>':name==='brushes'||sjBrush?'<canvas class="brush-preview" width="120" height="40" aria-hidden="true"></canvas>':`<kbd>${shortcut||''}</kbd>`}</button>`;
  }).join('');
  if(name==='sj-brushes')brushLibrary.open();
  if(name==='brushes')for(const preview of m.querySelectorAll('.brush-preview')){
    const tool=preview.parentElement.dataset.command.slice(5),context=preview.getContext('2d');
    const sample=createStroke(context,tool,{color:getComputedStyle(m).color,size:8,opacity:1,seed:`preview:${tool}`,display:true});
    for(let x=8;x<=112;x+=2)sample.move(x,20+8*Math.sin(x/25),1);sample.end();
  }
  if(name==='outline'||name==='fillStyle')for(const preview of m.querySelectorAll('button:not(.sj-outline) .shape-style-preview')){
    const style=preview.parentElement.dataset.command.split(':')[1],context=preview.getContext('2d',{willReadFrequently:true}),color=getComputedStyle(m).color;
    if(style==='none'){
      context.strokeStyle=color;context.lineWidth=1;context.setLineDash([3,3]);context.strokeRect(12.5,7.5,55,25);context.setLineDash([]);
      context.beginPath();context.moveTo(14,31);context.lineTo(66,9);context.stroke();
    }else drawShape(context,'rectangle',14,8,66,32,{stroke:color,fill:color,lineWidth:5,outline:name==='outline'?style:'none',fillStyle:name==='fillStyle'?style:'none'});
  }
  m.setAttribute('role', name==='sj'||name==='sj-brushes'?'dialog':'menu');
  if(name==='sj')m.setAttribute('aria-label','SJ Paint tools');else if(name==='sj-brushes')m.setAttribute('aria-label','Brush library');else m.removeAttribute('aria-label');
  const search=name==='sj'?installDiscovery(m):null;
  const r=anchor.getBoundingClientRect();m.hidden=false;m.style.left=Math.max(10,Math.min(r.left,innerWidth-m.offsetWidth-10))+'px';m.style.top=Math.max(10,Math.min(r.bottom+4,innerHeight-m.offsetHeight-10))+'px';
  if(name==='outline'){const brushes=new Map(sjBrushes().map(b=>['outline:sj-'+b.id,b]));outlinePreviews.show(m,[...m.querySelectorAll('.sj-outline')].map(b=>[b.querySelector('canvas'),brushes.get(b.dataset.command)]));}
  const first = search ?? (name==='sj-brushes' ? brushLibrary.shown() : m.querySelector('button:not(:disabled)'));
  first?.focus({preventScroll:true});
  first?.scrollIntoView({block:'nearest',inline:'nearest'});
  if(name==='file')void refreshRecent();
}
// Recent files. The cached list lets the submenu open without waiting on the desktop app.
let recentFiles=[],recentTimer=0,recentPointer=null;
const recentSignature=list=>JSON.stringify(list.map(({id,name,folder})=>[id,name,folder]));
async function refreshRecent(){
  const list=await listRecentFiles();
  if(recentSignature(list)===recentSignature(recentFiles))return;
  recentFiles=list;syncRecentMenu();
}
function recentTrigger(){return $('#menu').querySelector('[data-submenu="recent"]');}
function syncRecentMenu(){
  const trigger=recentTrigger();if(!trigger||$('#menu').hidden)return;
  trigger.disabled=!recentFiles.length;
  if($('#submenu').hidden)return;
  if(!recentFiles.length){closeSubmenu();return;}
  const sub=$('#submenu'),index=[...sub.querySelectorAll('button')].indexOf(document.activeElement);
  renderRecent();
  if(index>=0)sub.querySelectorAll('button')[Math.min(index,recentFiles.length-1)]?.focus({preventScroll:true});
}
function renderRecent(){
  const names=new Map();for(const f of recentFiles)names.set(f.name,(names.get(f.name)||0)+1);
  $('#submenu').innerHTML=recentFiles.map(f=>{
    const shared=names.get(f.name)>1&&f.folder;
    return `<button type="button" role="menuitem" data-recent-file="${esc(f.id)}" title="${esc(shared?`${f.name} (${f.folder})`:f.name)}"><span class="recent-name">${esc(f.name)}</span>${shared?`<span class="recent-folder">${esc(f.folder)}</span>`:''}</button>`;
  }).join('');
}
function placeSubmenu(){
  const menu=$('#menu'),sub=$('#submenu'),trigger=recentTrigger();if(!trigger)return;
  const m=menu.getBoundingClientRect(),t=trigger.getBoundingClientRect(),w=sub.offsetWidth,h=sub.offsetHeight;
  // Beside the menu when it fits, else on its left, else against the window edge so the Recent entry stays visible.
  let left=m.right-2;if(left+w>innerWidth-10)left=m.left-w+2<10?innerWidth-w-10:m.left-w+2;
  sub.style.left=Math.max(10,Math.min(left,innerWidth-w-10))+'px';
  sub.style.top=Math.max(10,Math.min(t.top-6,innerHeight-h-10))+'px';
}
function openSubmenu({focus=false}={}){
  const trigger=recentTrigger();if(!trigger||trigger.disabled||$('#menu').hidden||!recentFiles.length)return;
  clearTimeout(recentTimer);
  const sub=$('#submenu');
  if(sub.hidden){renderRecent();sub.hidden=false;trigger.setAttribute('aria-expanded','true');placeSubmenu();}
  if(focus)sub.querySelector('button')?.focus({preventScroll:true});
}
function closeSubmenu({focus=false}={}){
  clearTimeout(recentTimer);
  const sub=$('#submenu'),trigger=recentTrigger();
  if(sub.hidden)return;
  const inside=sub.contains(document.activeElement);
  sub.hidden=true;sub.innerHTML='';trigger?.setAttribute('aria-expanded','false');
  if((focus||inside)&&trigger?.isConnected)trigger.focus({preventScroll:true});
}
// Is the pointer moving from its last position toward the submenu? Then the move is not a change of mind.
function headingForSubmenu(from,to){
  const sub=$('#submenu');if(sub.hidden||!from)return false;
  const r=sub.getBoundingClientRect(),edge=r.left>=$('#menu').getBoundingClientRect().left?r.left:r.right;
  const [a,b]=[{x:edge,y:r.top},{x:edge,y:r.bottom}];
  const side=(p,q,s)=>(q.x-p.x)*(s.y-p.y)-(q.y-p.y)*(s.x-p.x);
  const d1=side(from,a,to),d2=side(a,b,to),d3=side(b,from,to);
  return !((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0));
}
$('#menu').addEventListener('pointerover',e=>{
  const item=e.target.closest('button');if(!item||$('#submenu').hidden&&!item.matches('[data-submenu]'))return;
  if(item.matches('[data-submenu]')){openSubmenu();return;}
  const from=recentPointer;
  if(headingForSubmenu(from,{x:e.clientX,y:e.clientY})){clearTimeout(recentTimer);recentTimer=setTimeout(()=>closeSubmenu(),400);}
  else closeSubmenu();
});
$('#menu').addEventListener('pointermove',e=>{recentPointer={x:e.clientX,y:e.clientY};});
$('#submenu').addEventListener('pointerenter',()=>clearTimeout(recentTimer));
function recentKeydown(e){
  if($('#menu').hidden||e.ctrlKey||e.metaKey||e.altKey)return false;
  const sub=$('#submenu'),active=document.activeElement;
  if(!sub.hidden&&sub.contains(active)){
    const items=[...sub.querySelectorAll('button')],index=items.indexOf(active);
    if(e.key==='ArrowLeft'||e.key==='Escape'){e.preventDefault();closeSubmenu({focus:true});return true;}
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(index+(e.key==='ArrowDown'?1:items.length-1))%items.length]?.focus();return true;}
    return e.key==='Tab';
  }
  if(active?.matches?.('[data-submenu]')&&e.key==='ArrowRight'){e.preventDefault();openSubmenu({focus:true});return true;}
  if((e.key==='Escape'||e.key==='ArrowLeft')&&!sub.hidden){e.preventDefault();closeSubmenu({focus:true});return true;}
  return false;
}
function closeMenu(){quickMenu.close();closeSubmenu();const menu=$('#menu'),anchor=menuAnchor,restore=menu.contains(document.activeElement);menu.hidden=true;menuAnchor=null;if(anchor){anchor.setAttribute('aria-expanded','false');if(restore&&anchor.isConnected)anchor.focus({preventScroll:true});}}
void refreshRecent();
$('#menu').setAttribute('role','menu');
for(const opener of document.querySelectorAll('[data-menu],[data-action="rotate-menu"],[data-action="flip-menu"]')){opener.setAttribute('aria-haspopup',['sj','sj-brushes'].includes(opener.dataset.menu)?'dialog':'menu');opener.setAttribute('aria-controls','menu');opener.setAttribute('aria-expanded','false');}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#menu,#submenu,#quick-menu,[data-menu],[data-action="rotate-menu"],[data-action="flip-menu"]'))closeMenu();});
document.addEventListener('focusin',e=>{
  if($('#menu').hidden)return;
  if(!$('#menu').contains(e.target)&&!$('#submenu').contains(e.target)&&e.target!==menuAnchor)closeMenu();
  else if($('#menu').contains(e.target)&&!e.target.matches('[data-submenu]'))closeSubmenu();
});
document.addEventListener('click',safe(async e=>{
  const t=e.target.closest('button,[data-layer]');if(!t)return;
  if(t.dataset.pane||t.dataset.step){await executeAction(t.dataset.pane||t.dataset.step,e);return;}
  if(t.dataset.tool){chooseTool(t.dataset.tool);return;}
  if(t.dataset.menu){showMenu(t.dataset.menu,t);return;}
  if(t.dataset.submenu){openSubmenu({focus:true});return;}
  if(t.dataset.recentFile){const id=t.dataset.recentFile;closeMenu();await withFileOperation(()=>openDocument(()=>openRecentFile(id)));return;}
  if(t.dataset.wandMode){state.wandMode=t.dataset.wandMode;updateToolState();return;}
  if(t.dataset.kind && t.closest('#menu') && ['adjustment-layer','vector-lines'].includes(t.dataset.kind)){
    const id=$('#menu').dataset.tagTarget.slice(6);closeMenu();finishPending();doc.selectLayer(id);await executeAction(t.dataset.kind,e);return;
  }
  if(t.dataset.layerTag!==undefined){
    const [kind,id]=$('#menu').dataset.tagTarget.split(':'),tag=t.dataset.layerTag||null;closeMenu();
    if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();
    if(kind==='group')doc.setGroup(id,{tag});else doc.setLayer(id,{tag});
    return;
  }
  if(t.dataset.command){const cmd=t.dataset.command;closeMenu();if(cmd.startsWith('tool:')||cmd.startsWith('sjbrush:'))chooseTarget(cmd);else if(cmd.startsWith('outline:')||cmd.startsWith('fillStyle:')){const kind=cmd.slice(0,cmd.indexOf(':')),value=cmd.slice(kind.length+1);state[kind]=value;updateToolState();updatePendingStyle();}else await executeAction(cmd,e);return;}
  if(t.dataset.textAlign){const focus=takeTextFocus(t);state.align=t.dataset.textAlign;updateToolState();styleText();restoreTextFocus(focus);return;}
  if(t.dataset.color||t.dataset.recent){const focus=takeTextFocus(t),color=t.dataset.color||t.dataset.recent;chooseColor(colorSlot(e.shiftKey),color);preferences.remember(color);styleText();updatePendingStyle();restoreTextFocus(focus);return;}
  if(t.dataset.groupFold){const id=t.dataset.groupFold;if(collapsedGroups.has(id))collapsedGroups.delete(id);else collapsedGroups.add(id);render();return;}
  if(t.dataset.groupVisible||t.dataset.groupRemove||t.dataset.groupRename){
    if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();
    if(t.dataset.groupVisible){const g=doc.group(t.dataset.groupVisible);if(g)doc.setGroup(g.id,{visible:!g.visible});}
    else if(t.dataset.groupRemove)doc.ungroup(t.dataset.groupRemove);
    else{const g=doc.group(t.dataset.groupRename),target=doc.captureEditTarget();if(!g)return;const values=await dialog('Rename group',`<label>Name<input name="name" value="${esc(g.name)}" required maxlength="100"></label>`);if(values&&doc.matchesEditTarget(target)&&values.name.trim())doc.setGroup(g.id,{name:values.name.trim()});}
    return;
  }
  if(t.dataset.visible){if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();const l=doc.layers.find(l=>l.id===t.dataset.visible);doc.setLayer(l.id,{visible:!l.visible});return;}
  if(t.dataset.layerSelect||t.dataset.layer){if(activePointerId!==null)cancelPointerInteraction();commitText();finishPending();doc.selectLayer(t.dataset.layerSelect||t.dataset.layer);return;}
  if(t.dataset.action){const a=t.dataset.action,focus=textStyleActions.has(a)?takeTextFocus(t):null;if(!['commit-text','redo'].includes(a)&&!textStyleActions.has(a))commitText();try{await executeAction(a,{...e,currentTarget:t,target:t});}finally{restoreTextFocus(focus);}}
}));
document.addEventListener('contextmenu',e=>{const t=e.target.closest('[data-color],[data-recent]');if(t){e.preventDefault();const focus=takeTextFocus(t),color=t.dataset.color||t.dataset.recent;chooseColor('secondary',color);preferences.remember(color);styleText();updatePendingStyle();restoreTextFocus(focus);}});
// Custom shortcuts switch to a tool or brush. A saved shortcut can name a custom brush that was deleted since.
const targetExists=target=>target.startsWith('command:')?target in COMMAND_TARGETS:target.startsWith('tool:')?Object.values(preferences.toolGroups).some(items=>items.some(item=>'tool:'+item.id===target)):sjBrushes().some(b=>'sjbrush:'+b.id===target);
/** Run a shortcut. `press` says what a hold waits for: { key } or { button }, and `modifier` for Ctrl or Shift alone. */
function useShortcut(shortcut,press,repeat=false){
  const row=findShortcut(customShortcuts,shortcut,targetExists);if(!row)return false;
  if(row.target.startsWith('command:')){if(!repeat){const opened=row.target==='command:quick-menu'&&quickMenu.isOpen();closeMenu();if(!opened)chooseTarget(row.target);}}else if(!row.hold){closeMenu();chooseTarget(row.target);}else if(!repeat){if(!press.modifier)quickMenu.close();holdTarget(row.target,press);}
  return true;
}
const canUseShortcut=()=>!document.querySelector('dialog[open]')&&!textEditor&&!typing(document.activeElement);
const keyId=e=>e.code||String(e.key).toLowerCase();
// The mouse Back and Forward buttons only run shortcuts. During a stroke the canvas holds back mouse events, so a press arrives as a pointermove.
for(const type of ['pointermove','mousedown','mouseup','auxclick'])document.addEventListener(type,e=>{if(e.button===3||e.button===4)e.preventDefault();},true);
// A slider, checkbox or list keeps its keys but has no use for these buttons, so only fields that take text hold them back.
const typing=element=>element?.matches('textarea,input:not([type=range],[type=checkbox],[type=radio],[type=color],[type=button])');
for(const type of ['pointerdown','pointermove'])document.addEventListener(type,safe(e=>{
  if(!(e.button===3&&e.buttons&8||e.button===4&&e.buttons&16)||!canUseShortcut())return;
  useShortcut(mouseShortcut(e),{button:e.button});
}));
// While a side button is down the browser reports other buttons as pointermove. Pass them on as the presses and releases they are.
const BUTTON_BITS=[1,4,2,8,16];
window.addEventListener('pointermove',e=>{
  if(held?.button===undefined||![0,1,2].includes(e.button))return;
  e.stopImmediatePropagation();
  e.target.dispatchEvent(new PointerEvent(e.buttons&BUTTON_BITS[e.button]?'pointerdown':'pointerup',e));
},true);
for(const type of ['pointermove','pointerup','mouseup'])window.addEventListener(type,e=>{if(e.isTrusted&&held?.button!==undefined&&!(e.buttons&BUTTON_BITS[held.button]))endHold();});
for(const type of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,()=>{if(held?.ending)endHold();});
window.addEventListener('blur',endHold);
// Ctrl or Shift pressed by itself. One held for a stroke, a scroll, a click or another key is not a tap.
const modifier=modifierTap(500);
window.addEventListener('keydown',e=>{
  modifier.down(e);if(activePointerId!==null||e.isComposing)modifier.cancel();
  if(held?.key===keyId(e)){e.preventDefault();return;}
  if(held?.modifier)endHold();
  const shortcut=e.repeat||e.isComposing||!canUseShortcut()?null:modifierShortcut(e);
  if(shortcut&&findShortcut(customShortcuts,shortcut,targetExists)?.hold)useShortcut(shortcut,{key:keyId(e),modifier:true});
},true);
window.addEventListener('keyup',e=>{if(held?.key===keyId(e))endHold();},true);
for(const type of ['pointerdown','wheel','blur'])window.addEventListener(type,()=>modifier.cancel(),{capture:true,passive:true});
document.addEventListener('keyup',safe(e=>{
  const shortcut=modifier.up(e);
  if(shortcut&&activePointerId===null&&canUseShortcut()&&!findShortcut(customShortcuts,shortcut,targetExists)?.hold)useShortcut(shortcut);
}));
document.addEventListener('keydown',safe(async e=>{
  // IME candidate navigation belongs to the composing input, including Escape.
  if(e.isComposing)return;
  if(document.querySelector('dialog[open]'))return;
  // Keys belong to the open quick menu, so none of them changes the picture behind it. A custom shortcut still runs and closes it.
  if(quickMenu.isOpen()){if(!quickMenu.keydown(e)){e.preventDefault();useShortcut(keyShortcut(e),{key:keyId(e)},e.repeat);}return;}
  if(recentKeydown(e))return;
  if(e.key==='Escape'&&!$('#menu').hidden){e.preventDefault();closeMenu();return;}
  if(!$('#menu').hidden&&$('#menu').contains(e.target)&&menuAnchor?.dataset.menu==='selection'&&e.key==='Delete'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){
    e.preventDefault();if(doc.selection){closeMenu();await executeAction('delete-selection',e);}return;
  }
  if(e.target.closest('.sj-search') && e.key!=='Escape')return;
  if(!$('#menu').hidden&&$('#menu').contains(e.target)&&menuAnchor?.dataset.menu==='sj-brushes'){if(brushLibrary.keydown(e))return;}
  else if(!$('#menu').hidden&&$('#menu').contains(e.target)&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
    e.preventDefault();const buttons=[...$('#menu').querySelectorAll('button:not(:disabled):not([hidden]):not(.sj-search button)')];const index=buttons.indexOf(document.activeElement);
    buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length]?.focus();return;
  }
  const edit=/INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  if(e.key==='Escape'){if(canvasResize.cancel()){e.preventDefault();return;}if(['outline','pan','pick'].includes(drag?.kind)){cancelPointerInteraction();e.preventDefault();return;}if(sjPalette.picking()){sjPalette.stopPicking();e.preventDefault();return;}if(cloneSource.picking&&activePointerId===null){cloneSource.ask(false);updateToolState();e.preventDefault();return;}const canceled=cancelPointerInteraction();if(doc.hasSelectionSession){doc.cancelSelection();e.preventDefault();return;}if(canceled){e.preventDefault();return;}if(escapeShowsPanels({hidden:panelsView.hidden(),drawing:pendingDrawing()||Boolean(textEditor),selection:Boolean(doc.selection)})){panelsView.show();e.preventDefault();return;}closeMenu();if(textEditor){disposeText();doc.cancel();}doc.deselect();changed();return;}
  const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
  // Save belongs to the document even while a text or numeric field has focus.
  // Editing keys such as Undo, Select All and clipboard shortcuts stay local.
  // Paint's text formatting keys belong to the focused text draft.
  if(textEditor&&e.target===textEditor.el&&e.ctrlKey&&!e.shiftKey&&!e.altKey&&!e.metaKey&&['b','i','u'].includes(key)){e.preventDefault();actions[{b:'bold',i:'italic',u:'underline'}[key]]();return;}
  if(edit&&!(mod&&key==='s'))return;let action;
  // Space in an open menu chooses the focused entry, also when Space is a custom shortcut.
  if(!edit&&!(key===' '&&e.target.closest('#menu,#submenu'))&&useShortcut(keyShortcut(e),{key:keyId(e)},e.repeat)){e.preventDefault();return;}
  if(e.altKey||(e.ctrlKey&&e.metaKey))return;
  if(key==='f2'&&!mod&&!e.shiftKey&&e.target.closest('#layer-list [data-layer]')){e.preventDefault();await renameLayer(e.target.closest('[data-layer]').dataset.layer);return;}
  if(e.ctrlKey&&key===' '&&!e.shiftKey&&!e.altKey&&(e.target===overlay||e.target===selectionRotation)&&(doc.selection||pendingShape)){
    if(activePointerId!==null)return;
    e.preventDefault();finishPending();doc.commitSelection();changed();return;
  }
  // Explicit Key/Modifiers pairs decoded from the pinned Paint XBF resources.
  if(e.ctrlKey&&!e.altKey&&!e.metaKey){
    const referenceAction=(e.shiftKey?{n:'add-layer',pageup:'layer-up',pagedown:'layer-down',delete:'delete-layer',x:'crop'}:{h:'toggle-layer',r:'rulers',g:'grid',t:'collapse',pageup:'zoom-in',pagedown:'zoom-out','1':'fit','0':'zoom-100'})[key];
    if(referenceAction){e.preventDefault();await executeAction(referenceAction);return;}
  }
  if(mod){action=({n:'new',o:'open',s:e.shiftKey?'save-as':'save',z:e.shiftKey?'redo':'undo',y:'redo',c:e.shiftKey?'copy-all':'copy',x:'cut',v:'paste',a:'select-all',p:'print',e:'properties',w:'resize','+':'zoom-in','=':'zoom-in','-':'zoom-out',b:e.shiftKey?'background':undefined,h:e.shiftKey?'toggle-background':undefined,i:e.shiftKey?'invert-selection':'invert-colors',f1:'collapse'})[key];}
  else if(key==='f11')action='fullscreen';else if(key==='f12')action='save-as';else if(key==='delete')action='delete';else if(key==='enter'){if(e.target.closest('button,a[href]'))return;commitText();if(!pendingShape)finishPending();e.preventDefault();return;}
  else if(doc.selection&&['arrowup','arrowdown','arrowleft','arrowright'].includes(key)){e.preventDefault();const step=e.shiftKey?10:1;doc.translateSelection(inPicture(key==='arrowright'?step:key==='arrowleft'?-step:0),key==='arrowdown'?step:key==='arrowup'?-step:0);return;}
  if(action){e.preventDefault();await executeAction(action);}
}));
let leaveAuthorization=null;
function pendingDrawing(){return Boolean(textEditor?.el.value.trim()||curve||polygon.length||stroke||covering||shapePreview||pendingShape);}
window.addEventListener('beforeunload',e=>{
  const approved=leaveAuthorization&&!fileOperation&&!pendingDrawing()&&doc.matchesEditTarget(leaveAuthorization);
  leaveAuthorization=null;
  if(!approved&&(fileOperation||doc.dirty||pendingDrawing())){e.preventDefault();e.returnValue='';}
});
window.paintDesktop?.onCloseRequested?.(async requestId=>{
  let allow=false;
  try {
    allow=Boolean(await withFileOperation(()=>canDiscard({fileOperationOwned:true})));
    if(allow&&!pendingDrawing()){
      const approved=doc.captureEditTarget();
      if(recovery)await recovery.clear();
      allow=doc.matchesEditTarget(approved)&&!pendingDrawing();
      if(allow)leaveAuthorization=approved;
    }else allow=false;
  } catch(error){toast(errorMessage(error));}
  try {await window.paintDesktop.finishClose({requestId,allow});}
  catch(error){leaveAuthorization=null;toast(errorMessage(error));}
});
viewport.addEventListener('dragover',e=>{
  e.preventDefault();
  const files=e.dataTransfer.types.includes('Files');
  viewport.classList.toggle('drop-target',files);
  if(!files)e.dataTransfer.dropEffect='none';
});
viewport.addEventListener('dragleave',()=>viewport.classList.remove('drop-target'));
viewport.addEventListener('drop',safe(async e=>{e.preventDefault();viewport.classList.remove('drop-target');const f=e.dataTransfer.files[0];if(f)await withFileOperation(()=>openDocument(()=>isProjectFile(f.name)?readProjectFile(f):readImageFile(f)));}));
const canvasResize=bindCanvasResize({doc,stage,viewport,view:documentView,zoom:()=>state.zoom,canStart:()=>activePointerId===null,prepare:()=>{commitText();finishPending();overlay.focus({preventScroll:true});},changed,reportError:error=>toast(errorMessage(error))});
const renderDimensions=bindDimensions({
  doc,element:$('#dimensions'),applyIcon:icon('check',14),
  canStart:()=>activePointerId===null&&!canvasResize.candidate,
  prepare:()=>{commitText();finishPending();},
  focusCanvas:()=>overlay.focus({preventScroll:true}),reportError:error=>toast(errorMessage(error)),
});
$('#pixel-perfect').addEventListener('change',e=>{state.pixelPerfect=e.target.checked;});
$('#sj-stabilizer').addEventListener('input',e=>{state.sjStabilizer=Number(e.target.value)||0;});$('#sj-symmetry').addEventListener('change',e=>{state.sjSymmetry=e.target.value;changed();});$('#sj-snap').addEventListener('change',safe(()=>actions['sj-snap']()));$('#fill-gap').addEventListener('change',e=>{state.fillGap=Math.max(0,Math.min(40,Math.round(Number(e.target.value)||0)));e.target.value=state.fillGap;});$('#fill-expand').addEventListener('change',e=>{state.fillExpand=Math.max(0,Math.min(20,Math.round(Number(e.target.value)||0)));e.target.value=state.fillExpand;});$('#fill-all-layers').addEventListener('change',e=>{state.fillAllLayers=e.target.checked;});$('#gradient-type').addEventListener('change',e=>{state.gradientType=e.target.value;});$('#gradient-fade').addEventListener('change',e=>{state.gradientFade=e.target.checked;});$('#wand-contiguous').addEventListener('change',e=>{state.wandContiguous=e.target.checked;});$('#wand-all-layers').addEventListener('change',e=>{state.wandAllLayers=e.target.checked;});
const catalogs=setupCatalogs({brushLibrary,sjBrushes,state,chooseTarget,executeAction,safe,esc,toast,custom:()=>customBrushes,toHex});
const toolPanes=setupToolPanes({state,presetBrush,currentSjBrush,brushChanges,chooseTool,chooseSjBrush,updateToolState,openBrushEditor,safe,esc,showMenu,executeAction});
const overview=setupNavigator({doc,viewport,stage,state,documentView,setZoom,fit});
const transformPane=setupTransform({doc,safe});
renderSjTools();render();requestAnimationFrame(fit);
// Expose the document only in development for focused browser workflow checks.
if(import.meta.env.DEV)window.paintApp={doc,state,actions,setZoom,checkForUpdates,reference};
if(recovery){
  if(recovery.enabled)void recoveryDialog(true);
  window.addEventListener('blur',()=>{void recovery.flush();});
}
void safe(async()=>{
  const bridge=window.paintDesktop;
  if(!bridge?.checkForUpdate)return;
  // Allow the first drawing frame to reach the screen before checking the update service.
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  storeManagedUpdates=Boolean(await bridge.updateManagedByStore?.());
  if(storeManagedUpdates)return;
  // A failed install start reopens the app with a flag. Say so, and leave the dialog for the button.
  const failed=await bridge.updateInstallFailed?.();
  if(failed){$('#update-notice').hidden=false;updateStatus(`SJ Paint could not start the update. This copy is still version ${VERSION}. Use File > Check for updates to try again.`,false);}
  if(updateCheckOn())await checkForUpdates(failed?{automatic:true}:{startup:true});
  scheduleUpdateChecks();
})();
