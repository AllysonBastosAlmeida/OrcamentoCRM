import { useContext } from 'react';
import { createPortal } from 'react-dom';
import { ToolbarContext } from './toolbarContext.js';

export default function PageTools({ children, group }) {
  const target = useContext(ToolbarContext);
  if (target === undefined) return children;
  return target && createPortal(<div className={group}>{children}</div>, target);
}
