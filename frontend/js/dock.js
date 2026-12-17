/* Floating bottom dock (Trova Hospital shell).
   Built from the existing sidebar buttons: it never owns navigation logic, it just clicks the matching
   sidebar button, so every screen keeps working exactly as before. */
(function(){
  'use strict';
  var MAIN = ['dashboard','clients','courses','accounting','reports'];
  var nav = null, dock = null, pop = null, moreBtn = null;

  function viewButtons(){ return Array.prototype.slice.call(nav.querySelectorAll('button[data-view]')); }
  function labelOf(b){ var s = b.querySelector('span'); return s ? s.textContent.trim() : (b.getAttribute('title') || b.dataset.view); }
  function iconOf(b){ var s = b.querySelector('svg'); return s ? s.cloneNode(true) : document.createElement('span'); }

  function dockButton(src, cls){
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fdock-btn' + (cls ? ' ' + cls : '');
    btn.dataset.target = src.dataset.view;
    btn.appendChild(iconOf(src));
    var lbl = document.createElement('span');
    lbl.className = 'fdock-label';
    lbl.textContent = labelOf(src);
    btn.appendChild(lbl);
    btn.addEventListener('click', function(){ closePop(); src.click(); });
    return btn;
  }

  function closePop(){ if(pop){ pop.hidden = true; } if(moreBtn){ moreBtn.setAttribute('aria-expanded', 'false'); } }

  function build(){
    var all = viewButtons();
    if(!all.length) return false;
    var byView = {};
    all.forEach(function(b){ byView[b.dataset.view] = b; });

    dock = document.createElement('nav');
    dock.className = 'fdock';
    dock.setAttribute('aria-label', 'التنقل السريع');
    var inner = document.createElement('div');
    inner.className = 'fdock-inner';

    MAIN.forEach(function(v){ if(byView[v]) inner.appendChild(dockButton(byView[v])); });

    var rest = all.filter(function(b){ return MAIN.indexOf(b.dataset.view) < 0 && !b.closest('.nav-dock'); });
    if(rest.length){
      var wrap = document.createElement('div');
      wrap.className = 'fdock-slot';
      pop = document.createElement('div');
      pop.className = 'fdock-pop';
      pop.hidden = true;
      pop.setAttribute('role', 'menu');
      rest.forEach(function(b){
        var item = dockButton(b, 'fdock-pop-item');
        item.setAttribute('role', 'menuitem');
        pop.appendChild(item);
      });
      moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'fdock-btn';
      moreBtn.setAttribute('aria-haspopup', 'menu');
      moreBtn.setAttribute('aria-expanded', 'false');
      moreBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg><span class="fdock-label">المزيد</span>';
      moreBtn.addEventListener('click', function(e){
        e.stopPropagation();
        var open = pop.hidden;
        pop.hidden = !open;
        moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      wrap.appendChild(pop);
      wrap.appendChild(moreBtn);
      inner.appendChild(wrap);
    }
    dock.appendChild(inner);
    document.body.appendChild(dock);
    document.addEventListener('click', function(e){ if(pop && !pop.hidden && !e.target.closest('.fdock-slot')) closePop(); });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closePop(); });
    return true;
  }

  function sync(){
    if(!dock) return;
    var visible = nav.getClientRects().length > 0 && getComputedStyle(nav).visibility !== "hidden";
    dock.hidden = !visible;
    document.body.classList.toggle('has-fdock', visible);
    var active = nav.querySelector('button[data-view].active');
    var cur = active ? active.dataset.view : '';
    Array.prototype.forEach.call(dock.querySelectorAll('.fdock-btn[data-target]'), function(b){
      if(b.dataset.target === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    var inMore = pop && pop.querySelector('[data-target="' + cur + '"]');
    if(moreBtn){ if(inMore) moreBtn.setAttribute('aria-current', 'page'); else moreBtn.removeAttribute('aria-current'); }
  }

  function init(){
    nav = document.querySelector('nav.tabs');
    if(!nav || !build()) return;
    new MutationObserver(sync).observe(nav, { attributes: true, subtree: true, attributeFilter: ['class'] });
    if(window.IntersectionObserver) new IntersectionObserver(sync).observe(nav);
    window.addEventListener('resize', sync);
    sync();
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
