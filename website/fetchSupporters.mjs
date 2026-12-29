#!/usr/bin/env node

/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {writeFile} from 'node:fs/promises';

// These sponsors will be featured on the homepage.
// These backers donate >100 USD per month, and are
// reviewed by the Jest team to confirm they are not
// donating just to juice their SEO.
const FEATURED_SPONSORS = new Set([
  'datadog',
  'nx',
  'transloadit',
  'katalon_studio',
  'principal',
  'airbnb',
]);
const graphqlQuery = `
  {
    account(slug: "jest") {
      orders(status: ACTIVE, limit: 1000) {
        nodes {
          tier {
            slug
          }
          fromAccount {
            name
            slug
            website
            imageUrl
          }
          totalDonations {
            value
          }
        }
      }
    }
  }
`;

const response = await fetch('https://api.opencollective.com/graphql/v2', {
  body: JSON.stringify({query: graphqlQuery}),
  headers: {'Content-Type': 'application/json'},
  method: 'POST',
});
if (!response.ok) {
  throw new Error(`Open Collective responded with ${response.status}`);
}

const {data, errors} = await response.json();
if (errors) {
  throw new AggregateError(errors, 'Open Collective query failed');
}

const backersWithFeatured = data.account.orders.nodes.map(backer => {
  if (FEATURED_SPONSORS.has(backer.fromAccount.slug)) {
    backer.featured = true;
  }
  return backer;
});

await writeFile(
  new URL('backers.json', import.meta.url),
  JSON.stringify(backersWithFeatured),
);
console.log('Fetched 1 file: backers.json');
