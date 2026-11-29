import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { makeTheme, type ColorMode } from './theme';

/** MUI-12: escolha do tema guardada no navegador; sem ela, vale a preferência do sistema. */
const STORAGE_KEY = 'expense.colorMode';
const SYSTEM_DARK = '(prefers-color-scheme: dark)';

function storedMode(): ColorMode | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function systemMode(): ColorMode {
  return typeof window !== 'undefined' && window.matchMedia?.(SYSTEM_DARK).matches === false ? 'light' : 'dark';
}

const ColorModeContext = createContext<{ mode: ColorMode; toggle: () => void }>({ mode: 'dark', toggle: () => {} });

export function useColorMode() {
  return useContext(ColorModeContext);
}

export function ColorModeProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<ColorMode | null>(storedMode);
  const [system, setSystem] = useState<ColorMode>(systemMode);

  // Sem escolha guardada, acompanha o sistema mesmo com o app aberto.
  useEffect(() => {
    const query = window.matchMedia?.(SYSTEM_DARK);
    if (!query) return;
    const onChange = () => setSystem(query.matches ? 'dark' : 'light');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const mode = chosen ?? system;
  const theme = useMemo(() => makeTheme(mode), [mode]);
  const value = useMemo(
    () => ({
      mode,
      toggle: () => {
        const next: ColorMode = mode === 'dark' ? 'light' : 'dark';
        setChosen(next);
        try {
          localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Sem armazenamento (navegação privada): vale só nesta aba.
        }
      },
    }),
    [mode],
  );

  return (
    <ColorModeContext.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline enableColorScheme />
        {children}
      </ThemeProvider>
    </ColorModeContext.Provider>
  );
}
