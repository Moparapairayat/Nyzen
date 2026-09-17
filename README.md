# Nyzen Monorepo

Clean structure for three Expo apps sharing one mobile design/API package.

## Folder structure

```text
Nyzen/
  apps/
    user/
      assets/
      src/
        App.tsx
      index.ts
      app.json
      app.config.js
      package.json
      .env.example

    agent/
      assets/
      src/
        App.tsx
      index.ts
      app.json
      app.config.js
      package.json
      .env.example

    merchant/
      assets/
      src/
        App.tsx
      index.ts
      app.json
      app.config.js
      package.json
      .env.example

  packages/
    mobile-shared/
      assets/
      src/
        api/
        auth/
        components/
        config/
        navigation/
        screens/
        services/
        types/
      package.json

  package.json
  .gitignore
```

## Run

1. Install dependencies app by app:
   - `cd apps/user && npm install`
   - `cd ../agent && npm install`
   - `cd ../merchant && npm install`
2. Start any app:
   - `npm run dev:user`
   - `npm run dev:agent`
   - `npm run dev:merchant`
