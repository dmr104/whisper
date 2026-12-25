import { defineConfig } from '@vscode/test-cli';

export default defineConfig([
	{
		label: 'VS Code 1.99.0',
		version: '1.99.0',
		files: 'out/test/**/*.test.js',
	},
	{
		label: 'VS Code 1.143.1',
        version: '1.143.1',
        files: 'out/test/**/*.test.js',
	}
]);
