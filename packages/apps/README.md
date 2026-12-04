# @sigport/apps

The browser extensions and signer apps that [sigport](https://github.com/sigport/sigport)'s sign-in panel links to, as plain JSON. They are released on their own, so a new app reaches you without a new sigport, and you can pin the lists without pinning sigport.

- [`extensions.json`](extensions.json): browser extensions (NIP-07)
- [`signers.json`](signers.json): signer apps (NIP-46)

To add or remove an app for everyone, edit the JSON and open a pull request. To change the lists in your own app:

```ts
import { editApps, extensions, signers } from '@sigport/apps';
import { all } from '@sigport/core/all';

all({
  extension: { apps: (list) => editApps(list, { remove: ['flamingo'] }) },
  remote: { apps: editApps(signers, { only: ['amber', 'primal'] }), appsLimit: 3 },
});
```

See [Apps and pairing](https://sigport.dev/docs/guide/apps). MIT licensed.
