import UploadFile from '@mui/icons-material/UploadFile';
import Box from '@mui/material/Box';
import type { ChangeEvent, ReactNode } from 'react';

/**
 * Escolha de arquivo com cara de botão (MUI-13). É um `<label>` comum, sem papel de botão, com o
 * `<input type="file">` de verdade transparente por cima: o input recebe o foco e o clique (teclado e leitor de
 * tela falam com ele) e os testes continuam usando `selectFile`. Um `Button component="label"` do MUI ganharia
 * `role="button"` e o input ficaria aninhado num controle (axe: nested-interactive).
 */
export function FileButton({
  label,
  dataCy,
  accept,
  required,
  disabled,
  maxWidth,
  inputKey,
  onFile,
}: {
  label: ReactNode;
  dataCy: string;
  accept: string;
  required?: boolean;
  disabled?: boolean;
  maxWidth?: number;
  /** Troca o `key` para limpar o input depois de usar o arquivo. */
  inputKey?: string | number;
  onFile: (file: File | null) => void;
}) {
  return (
    <Box
      component="label"
      sx={(theme) => ({
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        height: 40,
        maxWidth,
        px: 1.5,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        color: disabled ? 'text.disabled' : 'text.primary',
        fontWeight: 600,
        fontSize: '0.8125rem',
        cursor: disabled ? 'default' : 'pointer',
        '&:hover': disabled ? undefined : { bgcolor: 'action.hover' },
        // Foco por teclado no input aparece no rótulo inteiro (MUI-11).
        '&:has(input:focus-visible)': {
          outline: `2px solid ${theme.palette.mode === 'dark' ? '#a5b4fc' : theme.palette.primary.main}`,
          outlineOffset: 2,
        },
      })}
    >
      <UploadFile fontSize="small" />
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {label}
      </Box>
      <Box
        component="input"
        key={inputKey}
        data-cy={dataCy}
        type="file"
        accept={accept}
        required={required}
        disabled={disabled}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onFile(e.target.files?.[0] ?? null)}
        sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'inherit' }}
      />
    </Box>
  );
}
