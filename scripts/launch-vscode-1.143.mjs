
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const version = '1.143.1';

const projectRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..'
);

// Reuses the existing download if VS Code 1.143.1 is already installed.
const vscodeExecutablePath =
    await downloadAndUnzipVSCode('1.143.1');

const child = spawn(
    vscodeExecutablePath,
    [
        `--extensionDevelopmentPath=${projectRoot}`,
        '--new-window',
        `--user-data-dir=${path.join(projectRoot, '.vscode-test', `manual-user-data-${version}`)}`
    ],
    {
        detached: true,
        stdio: 'ignore'
    }
);

child.unref();
