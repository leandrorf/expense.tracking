import DarkMode from '@mui/icons-material/DarkMode';
import LightMode from '@mui/icons-material/LightMode';
import IconButton from '@mui/material/IconButton';
import { useColorMode } from '../colorMode';

/** MUI-12: troca entre o tema claro e o escuro; a escolha fica guardada no navegador. */
export function ThemeToggle() {
  const { mode, toggle } = useColorMode();
  const label = mode === 'dark' ? 'Usar tema claro' : 'Usar tema escuro';
  return (
    // Dica nativa (`title`): o Tooltip do MUI traria o Popper (+12 KB gzip) só para isto.
    <IconButton aria-label={label} title={label} data-cy="theme-toggle" data-mode={mode} onClick={toggle} color="inherit">
      {mode === 'dark' ? <LightMode fontSize="small" /> : <DarkMode fontSize="small" />}
    </IconButton>
  );
}
