import {asFavorite,favoriteKey,searchTeams} from '/favorites.mjs';
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function createFavoritePicker({root,directoryStatus,onChange,enabledLeagues=()=>[]}) {
  const input=root.querySelector('#favoriteSearch'),list=root.querySelector('#favoriteResults'),chips=root.querySelector('#favoriteSelections'),status=directoryStatus||root.querySelector('#favoriteDirectoryStatus'),help=root.querySelector('#favoriteSearchStatus');
  let values=[],teams=[],rows=[],open=false,active=-1,loaded=false,directoryFailed=false;
  const key = favoriteKey;
  function showSelections() {
    chips.innerHTML=values.map((value,index)=>{
      const legacy=typeof value==='string',name=legacy?value:value.name;
      const detail=legacy?'Legacy · unqualified':`${value.league} · ${value.code}${enabledLeagues().includes(value.league)?'':' · hidden from game picker'}`;
      return `<li class="favorite-chip ${legacy?'legacy-favorite':''}"><span><b>${esc(name)}</b><small>${esc(detail)}</small></span><button type="button" data-remove-favorite="${index}" aria-label="Remove favorite ${esc(name)}${legacy?'':` (${esc(value.league)})`}">×</button></li>`;
    }).join('');
    root.querySelector('#legacyFavoriteHelp').hidden=!values.some(v=>typeof v==='string');
    root.querySelector('#favoriteCount').textContent=`${values.length}/100 selected`;
  }
  function render() {
    rows=searchTeams(teams,input.value);
    if(active>=rows.length)active=-1;
    input.setAttribute('aria-expanded',String(open));
    input.setAttribute('aria-activedescendant',open&&active>=0?`favorite-option-${active}`:'');
    list.hidden=!open;
    list.innerHTML=rows.map((team,index)=>{
      const selected=values.some(value=>key(value)===key(team));
      return `<li role="option" id="favorite-option-${index}" aria-selected="${selected}" data-favorite-index="${index}" class="favorite-option ${index===active?'is-active':''}${selected?' is-picked':''}"><span><b>${esc(team.name)}</b><small>${esc(team.league)} · ${esc(team.code)}${enabledLeagues().includes(team.league)?'':' · hidden from game picker'}</small></span><span aria-hidden="true">${selected?'✓':'+'}</span></li>`;
    }).join('');
    help.textContent=!loaded?'Loading team directory…':directoryFailed&&!teams.length?'Team directory unavailable. Your saved favorites are safe.':!rows.length?'No teams found. Try a city, team name or abbreviation.':`${rows.length===40?'First 40':rows.length} teams${rows.length===40?' · type more to narrow':''}. Use arrow keys and Enter to add. Selected teams show a checkmark.`;
    if(open&&active>=0)root.querySelector(`#favorite-option-${active}`)?.scrollIntoView?.({block:'nearest'});
  }
  function close(){open=false;active=-1;render();}
  function add(index) {
    if(input.matches?.(':disabled'))return;
    const team=rows[index];if(!team)return;
    if(values.some(value=>key(value)===key(team))){help.textContent=`${team.name} is already selected.`;return;}
    if(values.length>=100){help.textContent='Remove a favorite before adding another. You can save up to 100.';return;}
    values.push(asFavorite(team));input.value='';active=-1;showSelections();render();onChange();input.focus();
    help.textContent=`Added ${team.name} (${team.league}). Save to apply.`;
  }
  input.addEventListener('input',()=>{open=true;active=-1;render();});
  input.addEventListener('focus',()=>{open=true;render();});
  input.addEventListener('blur',close);
  input.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key==='Tab'){close();return;}
    if(event.key==='Enter'){event.preventDefault();if(open&&active>=0)add(active);return;}
    if(open&&['Home','End'].includes(event.key)){event.preventDefault();active=rows.length?(event.key==='Home'?0:rows.length-1):-1;render();return;}
    if(!['ArrowDown','ArrowUp'].includes(event.key))return;
    event.preventDefault();open=true;
    active=rows.length?(event.key==='ArrowDown'?(active+1)%rows.length:(active<0?rows.length-1:(active+rows.length-1)%rows.length)):-1;render();
  });
  // Keep focus on the combobox during mouse/touch selection. A blur never selects.
  list.addEventListener('pointerdown',event=>{if(event.target.closest('[data-favorite-index]'))event.preventDefault();});
  list.addEventListener('click',event=>{const option=event.target.closest('[data-favorite-index]');if(option)add(Number(option.dataset.favoriteIndex));});
  chips.addEventListener('click',event=>{
    const button=event.target.closest('[data-remove-favorite]');if(!button)return;
    const index=Number(button.dataset.removeFavorite);if(!Number.isInteger(index)||index<0||index>=values.length)return;
    values.splice(index,1);showSelections();render();onChange();input.focus();
  });
  return {
    getValues:()=>structuredClone(values),
    isEditing:()=>open||Boolean(input.value),
    setValues(next,{preserveSearch=false}={}){values=structuredClone(next||[]);if(!preserveSearch){input.value='';open=false;active=-1;}showSelections();render();},
    refresh(){showSelections();render();},
    async load(){
      try {
        const response=await fetch('/api/teams',{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error('Directory unavailable');
        const data=await response.json();if(!Array.isArray(data.teams))throw new Error('Invalid directory');
        teams=data.teams;loaded=true;directoryFailed=false;
        const limited=(data.sources||[]).filter(source=>source.status!=='current');
        status.textContent=limited.length?`${limited.map(source=>`${source.league}: ${source.status==='bundled'?'bundled directory':'saved directory'}`).join(' · ')}. ${limited.some(source=>source.error)?'Refresh unavailable; saved teams remain selectable.':'Available even when teams are not playing.'}`:'Team directory updated. Teams stay available during bye weeks and the off-season.';
      } catch {
        loaded=true;directoryFailed=true;status.textContent='Team directory could not load. Your saved favorites are safe. Reload the controller to try again.';
      }
      render();
    }
  };
}
