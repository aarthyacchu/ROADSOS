/**
 * useAppContext — convenience re-export of the App context hook.
 * Import from here in hooks/modules to avoid circular dep on App.jsx.
 */
export { useApp as useAppContext } from '../AppContext'
