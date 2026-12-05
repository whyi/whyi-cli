# Stable Extension API

## Contract

The extension API is available from the package export:

```js
import { loadLocalRecipes } from "whyi/extension-api";
```

The supported public contract includes:

- `RecipeFile`
- `TemplateDefinition`
- `WhyiConfig`
- `EffectiveConfig`
- `ConfigSource`
- `LocalRecipeError`
- `loadLocalRecipes`
- `PARTIAL_STATE_FILE`
- `verifyRemoteSource`
- `verifyRemoteProvenance`

## Local Recipe Manifest

Local extensions use `.whyi/recipes.json` with a versioned, static manifest:

```json
{
  "version": 1,
  "recipes": [
    {
      "name": "docs",
      "description": "Create and validate a local docs site",
      "templateDirectory": ".whyi/recipes/docs",
      "buildOutputs": ["dist/index.html"],
      "nextSteps": ["npm run dev"]
    }
  ]
}
```

The loader validates JSON shape, names, paths, build outputs, next steps,
symbolic-link safety, and in-project template boundaries. It does not execute
recipe code during discovery.

## Compatibility

- Extension manifest version: `1`
- Built-in, local, and future remote recipes share the same launch-engine contract.
- Public exports are additive unless a major release changes them.
- Remote recipe installation remains opt-in and requires separate provenance verification.
