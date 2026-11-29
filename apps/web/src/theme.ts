import { createTheme, type PaletteOptions } from '@mui/material/styles';

export type ColorMode = 'light' | 'dark';

/**
 * MUI-2 (ADR-0014, decisão 6): tema escuro com as cores de antes, fonte do sistema e densidade compacta.
 * MUI-11: o índigo de destaque do escuro é o `#818cf8` (contraste AA como texto: 6,0:1 no fundo e 4,9:1 nos
 * cartões), com texto escuro nos botões cheios. MUI-12: tema claro com a mesma regra (toda cor de texto com
 * pelo menos 4,5:1 sobre o branco e sobre o fundo `#f1f5f9`). `secondary` é o roxo do "previsto".
 */
const palettes: Record<ColorMode, PaletteOptions> = {
  dark: {
    mode: 'dark',
    primary: { main: '#818cf8', light: '#a5b4fc', dark: '#6366f1', contrastText: '#0f172a' },
    secondary: { main: '#a78bfa' },
    success: { main: '#4ade80' },
    error: { main: '#f87171' },
    warning: { main: '#fbbf24' },
    background: { default: '#0f172a', paper: '#1e293b' },
    text: { primary: '#e2e8f0', secondary: '#94a3b8' },
    divider: '#334155',
  },
  light: {
    mode: 'light',
    primary: { main: '#4f46e5', light: '#818cf8', dark: '#4338ca', contrastText: '#ffffff' },
    secondary: { main: '#7c3aed' },
    success: { main: '#15803d' },
    error: { main: '#b91c1c' },
    warning: { main: '#b45309' },
    info: { main: '#0369a1' },
    background: { default: '#f1f5f9', paper: '#ffffff' },
    text: { primary: '#0f172a', secondary: '#475569' },
    divider: '#cbd5e1',
  },
};

/** Contorno do foco por teclado (MUI-11), na cor de destaque mais visível de cada tema. */
const focusRing = (mode: ColorMode) => ({ outline: `2px solid ${mode === 'dark' ? '#a5b4fc' : '#4f46e5'}`, outlineOffset: 2 });

export function makeTheme(mode: ColorMode) {
  return createTheme({
    palette: palettes[mode],
    shape: { borderRadius: 8 },
    typography: {
      fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
      button: { textTransform: 'none', fontWeight: 600 },
      h1: { fontSize: '1.4rem', fontWeight: 700 },
      h2: { fontSize: '1.15rem', fontWeight: 700 },
      h3: { fontSize: '1rem', fontWeight: 700 },
    },
    components: {
      // MUI-11: foco por teclado explícito em botões, abas, ícones e itens clicáveis (não só o efeito do clique).
      MuiButtonBase: { styleOverrides: { root: { '&.Mui-focusVisible': focusRing(mode) } } },
      MuiCssBaseline: { styleOverrides: { 'summary:focus-visible': focusRing(mode) } },
      MuiTextField: { defaultProps: { size: 'small' } },
      MuiButton: { defaultProps: { size: 'small', disableElevation: true } },
      MuiIconButton: { defaultProps: { size: 'small' } },
      MuiTable: { defaultProps: { size: 'small' } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiTableCell: { styleOverrides: { root: { fontVariantNumeric: 'tabular-nums' } } },
      MuiTab: { styleOverrides: { root: { minHeight: 40, textTransform: 'none', fontWeight: 600 } } },
      MuiTabs: { styleOverrides: { root: { minHeight: 40 } } },
    },
  });
}
