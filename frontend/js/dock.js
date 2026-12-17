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
    // أدوات سريعة من القائمة القديمة (الإعدادات، المظهر): أيقونات فقط بعد فاصل
    var utils = Array.prototype.slice.call(nav.querySelectorAll('.nav-dock .nav-dock-btn'));
    if(utils.length){
      var sep = document.createElement('span');
      sep.className = 'fdock-sep';
      sep.setAttribute('aria-hidden', 'true');
      inner.appendChild(sep);
      utils.forEach(function(src){
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'fdock-btn fdock-util';
        var t = src.getAttribute('title') || src.getAttribute('aria-label') || '';
        b.setAttribute('aria-label', t);
        if(src.dataset.view) b.dataset.target = src.dataset.view;
        b.appendChild(iconOf(src));
        var lbl = document.createElement('span');
        lbl.className = 'fdock-label';
        lbl.textContent = t;
        b.appendChild(lbl);
        b.addEventListener('click', function(){ closePop(); src.click(); });
        inner.appendChild(b);
      });
    }
    dock.appendChild(inner);
    document.body.appendChild(dock);
    document.addEventListener('click', function(e){ if(pop && !pop.hidden && !e.target.closest('.fdock-slot')) closePop(); });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closePop(); });
    return true;
  }

  function sync(){
    if(!dock) return;
    var wrap = document.getElementById('app-wrap');
    var appShown = !wrap || getComputedStyle(wrap).display !== 'none';
    var visible = appShown && !window.matchMedia('(max-width: 900px)').matches;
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
    var wrapEl = document.getElementById('app-wrap');
    if(wrapEl) new MutationObserver(sync).observe(wrapEl, { attributes: true, attributeFilter: ['style', 'class'] });
    window.addEventListener('resize', sync);
    sync();
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
