import type { Extension } from '@codemirror/state';
import { css } from '@codemirror/lang-css';
import { go } from '@codemirror/lang-go';
import { html } from '@codemirror/lang-html';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { sql } from '@codemirror/lang-sql';
import { vue } from '@codemirror/lang-vue';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';

export function languageForFile(filePath: string): Extension {
  const clean = String(filePath || '').trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot < 0) return [];
  const ext = clean.slice(dot);

  switch (ext) {
    case '.js':
    case '.mjs':
    case '.cjs':
      return javascript();
    case '.jsx':
      return javascript({ jsx: true });
    case '.ts':
    case '.mts':
    case '.cts':
      return javascript({ typescript: true });
    case '.tsx':
      return javascript({ typescript: true, jsx: true });
    case '.vue':
      return vue();
    case '.html':
    case '.htm':
      return html();
    case '.css':
    case '.scss':
    case '.less':
      return css();
    case '.py':
    case '.pyi':
      return python();
    case '.java':
      return java();
    case '.go':
      return go();
    case '.rs':
      return rust();
    case '.json':
    case '.jsonc':
      return json();
    case '.yaml':
    case '.yml':
      return yaml();
    case '.xml':
    case '.svg':
      return xml();
    case '.sql':
      return sql();
    case '.md':
    case '.markdown':
      return markdown();
    default:
      return [];
  }
}
