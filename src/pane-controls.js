import { BRUSH_FIELDS } from './sj-brushes.js';
import { settingApplies } from './natural-media.js';
import { SHAPES } from './icons.js';

const labels = {
  size:'Size (px)', opacity:'Opacity (%)', tolerance:'Tolerance (%)',
  'sj-stabilizer':'Stabilizer', 'sj-symmetry':'Symmetry', 'sj-snap':'Snap shapes',
  'wand-contiguous':'Contiguous', 'wand-all-layers':'All layers',
  'gradient-type':'Type', 'gradient-fade':'Fade to transparent',
  'fill-gap':'Close gaps', 'fill-expand':'Expand', 'fill-all-layers':'All layers',
  'pixel-perfect':'Pixel perfect', 'font-size':'Font size', 'text-background':'Background fill',
};
const toolFields = {
  wand:['tolerance','wand-contiguous','wand-all-layers'],
  gradient:['opacity','gradient-type','gradient-fade'],
  'line-fill':['opacity','tolerance','fill-gap','fill-expand','fill-all-layers'],
  fill:['opacity','tolerance'],
  'pixel-pen':['size','opacity','pixel-perfect'],
  'sj-brush':['size','opacity','sj-stabilizer','sj-symmetry','sj-snap'],
  text:['font-size','text-background'],
  select:[],lasso:[],picker:[],zoom:[], 'lasso-erase':[], 'lasso-fill':['opacity'],
};
const textureFields = BRUSH_FIELDS.filter(f => ['flow','hardness','spacing','pressure','grain','texture','textureScale','textureAngle'].includes(f.name));

// The rail, SJ bar and text toolbar keep their existing validation and preview handlers.
function sharedField(id) {
  const label = document.createElement('label'), source = document.getElementById(id);
  const field = source.cloneNode(true);
  field.removeAttribute('id');
  field.removeAttribute('aria-orientation');
  field.removeAttribute('aria-label');
  field.dataset.control = id;
  label.append(labels[id],field);
  if (field.type === 'range') label.append(document.createElement('output'));
  const event = field.type === 'range' ? 'input' : 'change';
  field.addEventListener(event, () => {
    if (field.type==='checkbox') source.checked=field.checked;
    else source.value=field.value;
    source.dispatchEvent(new Event(event,{bubbles:true}));
  });
  return label;
}

export function setupToolPanes({state,presetBrush,currentSjBrush,brushChanges,chooseTool,chooseSjBrush,updateToolState,openBrushEditor,safe,esc,showMenu,executeAction}) {
  const options = document.getElementById('tool-options-body'), settings = document.getElementById('brush-settings-body');
  let shownTool, shownBrush;
  const name = document.createElement('strong');
  const button = (text, action) => {
    const el = document.createElement('button');
    el.type='button';
    el.textContent=text;
    el.onclick=safe(action);
    return el;
  };
  function menuButton(text,menu) {
    const b=button(text,()=>showMenu(menu,b));
    b.setAttribute('aria-haspopup','menu');
    return b;
  }
  function optionsForTool() {
    options.replaceChildren(name);
    const tool=state.tool;
    for (const id of toolFields[tool] ?? ['size','opacity']) options.append(sharedField(id));
    if (tool==='sj-brush') options.append(menuButton('Choose SJ brush','sj-brushes'));
    if (SHAPES.includes(tool)) options.append(menuButton('Outline','outline'),menuButton('Fill','fillStyle'));
    if (tool==='select'||tool==='lasso') options.append(menuButton('Selection options','selection'));
    if (tool==='picker') options.append(button('Swap previous color',()=>executeAction('swap-color')));
    if (tool==='zoom') {
      for (const [action,title] of [['zoom-in','Zoom in'],['zoom-out','Zoom out'],['fit','Fit picture']]) {
        options.append(button(title,()=>executeAction(action)));
      }
    }
    if (tool==='wand') {
      const group=document.createElement('div');
      group.className='pane-row';
      for(const [value,title] of [['replace','New'],['add','Add'],['subtract','Subtract']]) {
        const b=button(title,()=>{state.wandMode=value;updateToolState();});
        b.dataset.mode=value;
        group.append(b);
      }
      options.append(group);
    }
    if (tool==='lasso-erase') options.append(button('Switch to lasso fill',()=>chooseTool('lasso-fill')));
    if (tool==='lasso-fill') options.append(button('Switch to lasso erase',()=>chooseTool('lasso-erase')));
    shownTool=tool;
  }
  function settingsForBrush(brush) {
    const preset=presetBrush();
    settings.replaceChildren(menuButton(brush.label,'sj-brushes'));
    if(state.tool!=='sj-brush') {
      settings.append(button('Use this brush',()=>chooseSjBrush(brush.id)));
      return;
    }
    settings.append(...toolFields['sj-brush'].map(sharedField));
    const reset=button('Reset brush',()=>{
      brushChanges.delete(preset);
      shownBrush=null;
      updateToolState();
    });
    reset.disabled=!brushChanges.has(preset);
    for(const f of textureFields) {
      if (!settingApplies(f.name,brush.effect)) continue;
      const label=document.createElement('label');
      label.innerHTML = esc(f.label)+(f.options
        ? '<select>'+f.options.map(([v,t])=>'<option value="'+esc(v)+'">'+esc(t)+'</option>').join('')+'</select>'
        : `<input type="range" min="${f.min}" max="${f.max}"><output></output>`);
      const input=label.firstElementChild;
      input.dataset.setting=f.name;
      input.value=brush[f.name];
      const display=()=>{if(!f.options)label.lastElementChild.textContent=input.value+(f.unit||'');};
      input.oninput=()=>{
        brushChanges.set(preset,{...currentSjBrush(),[f.name]:f.options?input.value:input.valueAsNumber});
        display();
        reset.disabled=false;
      };
      display();
      settings.append(label);
    }
    settings.append(button('Edit and save brush…',()=>openBrushEditor()),reset);
  }
  function sync(body) {
    for (const input of body.querySelectorAll('[data-control]')) {
      const source=document.getElementById(input.dataset.control);
      if(input.type==='checkbox') input.checked=source.checked;
      else if (input!==document.activeElement || input.type!=='number') input.value=source.value;
      if(input.type==='range') input.nextElementSibling.textContent=source.value;
    }
  }
  function update() {
    if (!options.parentElement.hidden) {
      if(shownTool!==state.tool)optionsForTool();
      name.textContent=document.getElementById('tool-label').textContent;
      for (const b of options.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed',String(state.wandMode===b.dataset.mode));
      sync(options);
    }
    if (!settings.parentElement.hidden) {
      const key=state.tool==='sj-brush'?presetBrush():null;
      if(shownBrush!==key || settings.firstElementChild?.textContent!==currentSjBrush().label) {
        shownBrush=key;
        settingsForBrush(currentSjBrush());
      }
      sync(settings);
    }
  }
  function changed(e){
    if (!Object.hasOwn(labels,e.target.id)) return;
    if (!settings.parentElement.hidden) sync(settings);
    if (!options.parentElement.hidden) sync(options);
  }
  document.addEventListener('input',changed);
  document.addEventListener('change',changed);
  return {update};
}
