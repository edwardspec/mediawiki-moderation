import { defineConfig, globalIgnores } from "eslint/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import js from "@eslint/js";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const compat = new FlatCompat( {
	baseDirectory: __dirname,
	recommendedConfig: js.configs.recommended,
	allConfig: js.configs.all
} );

export default defineConfig( [ globalIgnores( [ "**/vendor" ] ), {
	extends: compat.extends(
		"wikimedia/client",
		"wikimedia/jquery",
		"wikimedia/mediawiki"
	),
	rules: {
		// These rules are not applicable,
		// because some of our scripts MUST interfere with third-party widgets.
		"no-jquery/no-global-selector": "off",

		// Don't want to disable console.log() with "why not preloaded" results
		// (this information is helpful for users who are trying to determine why).
		"no-console": "off",

		// Types to allow in jsDoc comments.
		"jsdoc/no-undefined-types": [ "warn", {
			definedTypes: [ "Deferred" ],
		} ],

		// TODO: should be fixed.
		"no-var": "off",
	},
} ] );
