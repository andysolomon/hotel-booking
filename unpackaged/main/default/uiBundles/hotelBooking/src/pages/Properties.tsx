import { useEffect, useState } from 'react';
import { gql } from '@salesforce/platform-sdk';
import { executeGraphQL } from '@/api/graphqlClient';

/**
 * RUNG 1 — read-only walking skeleton.
 * Proves the path: Salesforce data -> GraphQL/UI API -> React uiBundle render.
 *
 * Query notes (the GraphQL/UI API idioms worth knowing):
 *  - `uiapi.query.Property__c` — UI-API GraphQL surface; FLS is enforced (the
 *    Hotel_App_Access permset is what makes City__c / Price_Per_Night__c visible).
 *  - `Rooms__r` — the CHILD related list. It's `__r` because the Room__c lookup's
 *    relationshipName is "Rooms" (custom relationship => __r suffix).
 *  - Every scalar is wrapped in `{ value }` — you read `node.Name.value`, not `node.Name`.
 *  - Child related lists are kept ARG-FREE here (UI API doesn't accept ordering/scope on
 *    child connections the way it does on the top-level object) — we sort rooms in JS.
 *  - Only ONE level of children is supported (Property -> Rooms, not Rooms -> children).
 */
const PROPERTIES_QUERY = gql`
  query PropertiesWithRooms {
    uiapi {
      query {
        Property__c(first: 50, orderBy: { Name: { order: ASC } }) {
          edges {
            node {
              Id
              Name {
                value
              }
              City__c {
                value
              }
              Rooms__r {
                edges {
                  node {
                    Id
                    Name {
                      value
                    }
                    Price_Per_Night__c {
                      value
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

/**
 * Response shape, hand-typed for the walking skeleton. The scaffold can GENERATE this
 * (`npm run graphql:schema` then `npm run graphql:codegen` -> src/api/graphql-operations-types.ts)
 * once the query is gql-tagged like above — a rung-1 enhancement, not needed to render.
 * It mirrors the UI API envelope: data.uiapi.query.<Object>.edges[].node.<Field>.value
 */
interface StringValue {
  value: string | null;
}
interface NumberValue {
  value: number | null;
}
interface RoomNode {
  Id: string;
  Name: StringValue;
  Price_Per_Night__c: NumberValue;
}
interface PropertyNode {
  Id: string;
  Name: StringValue;
  City__c: StringValue;
  Rooms__r: { edges: Array<{ node: RoomNode | null }> };
}
interface PropertiesResponse {
  uiapi: { query: { Property__c: { edges: Array<{ node: PropertyNode | null }> } } };
}

interface RoomView {
  id: string;
  name: string;
  price: number | null;
}
interface PropertyView {
  id: string;
  name: string;
  city: string;
  rooms: RoomView[];
}

export default function Properties() {
  const [properties, setProperties] = useState<PropertyView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  useEffect(() => {
    executeGraphQL<PropertiesResponse, undefined>(PROPERTIES_QUERY)
      .then(data => {
        const edges = data.uiapi?.query?.Property__c?.edges ?? [];
        const views = edges
          .map(edge => edge?.node)
          // UI API edges can contain null nodes (e.g. a record the user can't see) — filter first.
          .filter((node): node is PropertyNode => Boolean(node))
          .map(node => ({
            id: node.Id,
            name: node.Name?.value ?? 'Unnamed property',
            city: node.City__c?.value ?? '—',
            rooms: (node.Rooms__r?.edges ?? [])
              .map(re => re?.node)
              .filter((room): room is RoomNode => Boolean(room))
              .map(room => ({
                id: room.Id,
                name: room.Name?.value ?? 'Room',
                price: room.Price_Per_Night__c?.value ?? null,
              }))
              // sort client-side (see query note about child-connection args)
              .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)),
          }));
        setProperties(views);
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Request failed'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p className="slds-p-around_large slds-text-body_small">Loading properties…</p>;
  }
  if (error) {
    return (
      <p className="slds-p-around_large slds-text-color_error slds-text-body_small">
        Error: {error}
      </p>
    );
  }

  return (
    <div className="slds-p-around_large">
      {/* SLDS page header — the standard object-home banner */}
      <div className="slds-page-header slds-m-bottom_medium">
        <div className="slds-page-header__row">
          <div className="slds-page-header__col-title">
            <div className="slds-media">
              <div className="slds-media__body">
                <h1 className="slds-page-header__title slds-truncate">Properties</h1>
                <p className="slds-page-header__name-meta">
                  {properties.length} propert{properties.length === 1 ? 'y' : 'ies'} · read-only
                  walking skeleton (rung 1)
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="slds-grid slds-wrap slds-gutters">
        {properties.map(property => (
          <div
            key={property.id}
            className="slds-col slds-size_1-of-1 slds-medium-size_1-of-2 slds-m-bottom_medium"
          >
            <article className="slds-card">
              <div className="slds-card__header slds-grid">
                <header className="slds-media slds-media_center slds-has-flexi-truncate">
                  <div className="slds-media__body">
                    <h2 className="slds-card__header-title">
                      <span className="slds-text-heading_small slds-truncate" title={property.name}>
                        {property.name}
                      </span>
                    </h2>
                    <p className="slds-text-body_small slds-text-color_weak">{property.city}</p>
                  </div>
                </header>
              </div>
              <div className="slds-card__body slds-card__body_inner">
                <ul className="slds-has-dividers_bottom-space">
                  {property.rooms.map(room => (
                    <li
                      key={room.id}
                      className="slds-item slds-grid slds-grid_align-spread slds-p-vertical_xx-small"
                    >
                      <span>{room.name}</span>
                      <span className="slds-text-color_weak">
                        {room.price == null ? '—' : `$${room.price}/night`}
                      </span>
                    </li>
                  ))}
                  {property.rooms.length === 0 && (
                    <li className="slds-text-color_weak slds-text-body_small">No rooms yet</li>
                  )}
                </ul>
              </div>
            </article>
          </div>
        ))}
      </div>
    </div>
  );
}
