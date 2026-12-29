import { ToolbarContext } from './toolbarContext.js';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, FilePlus2, Palette, Menu, PanelTop, X } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { acquireToken } from '../auth.js';
import LogoutButton from './LogoutButton.jsx';
import { navLinks } from './navLinks.js';

const palettes = {
  original: 'Original',
  ocean: 'Oceano',
  forest: 'Floresta',
  sand: 'Areia',
  lavender: 'Lavanda',
  graphite: 'Grafite',
};

function readPalette(key) {
  try {
    const saved = localStorage.getItem(key);
    if (Object.hasOwn(palettes, saved)) return saved;
  } catch {
    // Storage can be unavailable in private browsing.
  }
  return 'original';
}

const PAGE_TITLES = {
  '/': ['Visão geral'],
  '/orcamentos': ['Orçamentos'],
  '/clientes': ['Clientes'],
  '/contatos-internos': ['Equipe e contatos'],
  '/produtos': ['Produtos e serviços'],
  '/relatorios': ['Relatórios'],
};

const ProfessionalShell = ({ children, currentPath, user, mobileOpen, onMobileOpen, onMobileClose, onLogout, onCreateQuote, onUsePreviousInterface }) => {
  const paletteKey = 'crm-palette:' + (user?.email?.trim().toLowerCase() || 'guest');
  const [selection, setSelection] = useState(null);
  const palette = useMemo(
    () => selection?.key === paletteKey ? selection.value : readPalette(paletteKey),
    [selection, paletteKey],
  );

  useLayoutEffect(() => {
    if (palette === 'original') return;
    document.body.dataset.crmPalette = palette;
    return () => { delete document.body.dataset.crmPalette; };
  }, [palette]);

  function choosePalette(id) {
    setSelection({ key: paletteKey, value: id });
    try {
      localStorage.setItem(paletteKey, id);
    } catch {
      // Keep the selection for this session.
    }
  }

  // Let the picker close before Escape reaches window-level dialog handlers.
  const handlePickerKey = (event) => {
    if (event.key === 'Escape' && CSS.supports('selector(select:open)') && event.target.closest('select:open')) {
      event.stopPropagation();
    }
  };

  const [toolbar, setToolbar] = useState(null);
  const [title] = PAGE_TITLES[currentPath] || PAGE_TITLES['/'];
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const initials = useMemo(() => {
    const parts = (user?.name || 'CC').trim().split(/\s+/).slice(0, 2);
    return parts.map((part) => part[0]).join('').toUpperCase();
  }, [user?.name]);
  const baseUrl = import.meta.env.BASE_URL || '/';
  const logoUrl = `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}logo.png`;

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    const loadPhoto = async () => {
      try {
        const token = await acquireToken();
        const response = await fetch('https://graph.microsoft.com/v1.0/me/photo/$value', { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setProfilePhotoUrl(objectUrl);
      } catch (error) {
        console.info('[profile] Foto Microsoft indisponível; usando iniciais.', error);
      }
    };
    loadPhoto();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [user?.email]);

  useEffect(() => {
    function dismissAccount(event) {
      const menu = document.querySelector('.professional-account-menu[open]');
      if (!menu) return;
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        menu.querySelector('summary').focus();
      } else if (menu.contains(event.target)) {
        return;
      }
      menu.open = false;
    }

    document.addEventListener('pointerdown', dismissAccount);
    document.addEventListener('keydown', dismissAccount);
    return () => {
      document.removeEventListener('pointerdown', dismissAccount);
      document.removeEventListener('keydown', dismissAccount);
    };
  }, []);

  const renderAvatar = (className = 'professional-avatar') => (
    <div className={className} aria-hidden="true">{profilePhotoUrl ? <img src={profilePhotoUrl} alt="" /> : initials}</div>
  );

  const navigation = (
    <nav className="professional-nav" aria-label="Navegação principal">
      {navLinks.map((link) => {
        const Icon = link.icon;
        return <NavLink key={link.to} to={link.to} end={link.to === '/'} onClick={onMobileClose} className={({ isActive }) => `professional-nav-link ${isActive ? 'professional-nav-link-active' : ''}`}><Icon className="h-[18px] w-[18px]" /><span>{link.label}</span></NavLink>;
      })}
    </nav>
  );

  const accountMenu = (mobile = false) => (
    <details className={`professional-account-menu ${mobile ? 'is-mobile' : ''}`}>
      <summary className="professional-user-card">
        {renderAvatar()}
        <div className="min-w-0 flex-1"><strong>{user?.name || 'Usuário'}</strong><span>Conta Microsoft</span></div>
        <ChevronDown className="professional-account-chevron h-4 w-4" />
      </summary>
      <div className="professional-account-popover">
        <fieldset className="palette-picker">
          <legend><Palette size={15} />Paleta de cores</legend>
          {Object.entries(palettes).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={palette === id} onClick={() => choosePalette(id)}>
              <span data-crm-palette={id} className="palette-sample" aria-hidden="true" />
              {label}
              {palette === id && <Check size={15} className="ml-auto" />}
            </button>
          ))}
        </fieldset>
        <button type="button" onClick={onUsePreviousInterface}><PanelTop className="h-4 w-4" /><span>Visual anterior</span></button>
        <LogoutButton onLogout={onLogout} className="professional-account-action professional-account-logout" />
      </div>
    </details>
  );

  return (
    <div className="professional-shell">
      <aside className="professional-sidebar">
        <div className="professional-brand"><div className="professional-logo"><img src={logoUrl} alt="Clever Connection" /></div><div><p>Clever Connection</p><span>CRM Comercial</span></div></div>
        <div className="professional-nav-label">Workspace</div>
        {navigation}
        <div className="professional-sidebar-footer">{accountMenu()}</div>
      </aside>

      {mobileOpen ? <div className="professional-mobile-overlay lg:hidden">
        <button type="button" className="professional-mobile-backdrop" onClick={onMobileClose} aria-label="Fechar menu" />
        <aside className="professional-mobile-drawer">
          <div className="professional-brand"><div className="professional-logo"><img src={logoUrl} alt="" /></div><div><p>Clever Connection</p><span>CRM Comercial</span></div><button type="button" className="professional-icon-btn ml-auto" aria-label="Fechar menu" onClick={onMobileClose}><X className="h-5 w-5" /></button></div>
          {navigation}
          <div className="professional-sidebar-footer">{accountMenu(true)}</div>
        </aside>
      </div> : null}

      <div className="professional-main" onKeyDown={handlePickerKey}>
        <header className="professional-topbar professional-content">
          <button type="button" className="professional-icon-btn lg:hidden" onClick={onMobileOpen} aria-label="Abrir menu"><Menu className="h-5 w-5" /></button>
          <h1>{title}</h1>
          <div className="page-tools" ref={setToolbar} />
          {!['/', '/orcamentos'].includes(currentPath) && (
            <button type="button" className="professional-primary-action" aria-label="Novo orçamento" onClick={onCreateQuote}><FilePlus2 className="h-4 w-4" /><span>Novo orçamento</span></button>
          )}
        </header>
        <main className="professional-content">
          <ToolbarContext.Provider value={toolbar}>{children}</ToolbarContext.Provider>
        </main>
      </div>
    </div>
  );
};

export default ProfessionalShell;
