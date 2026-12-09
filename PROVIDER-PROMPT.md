# Connect any tracking service with AI

Package Partner works with Ship24 and 17TRACK out of the box. For any other tracking API, an AI can write the setup for you.

1. Copy everything in the box below.
2. Paste it into your AI chat and replace the line in brackets with the service name and a link to its API docs (or paste the docs).
3. In Package Partner open **Settings → Tracking service → Custom**, paste the reply and click **Use this config**.
4. Paste that service's API key, click **Save key**, type a real tracking number and click **Test**.

You can also get this same prompt inside the app: **Settings → Custom → Copy AI prompt**.

```text
I use a desktop package tracker called "Package Partner". It can talk to any package-tracking API if I give it a JSON config.
Write that config for this tracking service: [SERVICE NAME, plus a link to its API docs or paste the docs here]

Reply with ONLY one JSON object (no explanation, no code fences) in exactly this shape:
- "name": the service name. "docsUrl": link to its API docs (https).
- "add" (optional): the request that registers/creates a tracking for a number, if the service needs that before results are available. Use null if not needed.
- "get" (required): the request that returns the tracking results (status + scan history) for one number.
- "test" (optional): a cheap request that only checks the key works (like account or quota info). Use null if there is none.
  Each request is { "method": "GET" or "POST", "url": "https://...", "headers": { ... }, "body": JSON or null }.
  Write {number} where the tracking number goes and {key} where my API key goes (in a header, the URL or the body).
  All requests must use https and the same website.
- "fields": dotted paths into the JSON the "get" request returns. Use .0 for the first item of a list (example: "data.0.track").
  "shipment": path to the one shipment object (all other paths are inside it). Inside it:
  "status", "statusText", "eta" (expected delivery date), "courier", "originCountry" and "destinationCountry" (2-letter codes if available), "destinationCity",
  "events": path to the list of scans/checkpoints. Inside each scan: "eventTime", "eventText", "eventLocation", "eventStatus".
  "errorMessage": path to the error text in an error reply (from the top of the reply). Leave out any field the service does not have.
- "statusMap": maps this service's status values to one of: pending, info_received, in_transit, out_for_delivery, failed_attempt, available_for_pickup, delivered, exception.

Use the service's real endpoints and field names from its documentation. Do not guess; if something is unclear, leave that field out.

Example of the shape (for a made-up service):
{
  "name": "ExampleTrack",
  "docsUrl": "https://docs.exampletrack.com/api",
  "add": {
    "method": "POST",
    "url": "https://api.exampletrack.com/v2/trackings",
    "headers": {
      "X-Api-Key": "{key}"
    },
    "body": {
      "tracking_number": "{number}"
    }
  },
  "get": {
    "method": "GET",
    "url": "https://api.exampletrack.com/v2/trackings/{number}",
    "headers": {
      "X-Api-Key": "{key}"
    },
    "body": null
  },
  "test": {
    "method": "GET",
    "url": "https://api.exampletrack.com/v2/account",
    "headers": {
      "X-Api-Key": "{key}"
    },
    "body": null
  },
  "fields": {
    "shipment": "data.tracking",
    "status": "status",
    "statusText": "latest_checkpoint.message",
    "eta": "expected_delivery",
    "courier": "carrier_name",
    "originCountry": "origin_country_iso2",
    "destinationCountry": "destination_country_iso2",
    "destinationCity": "destination_city",
    "events": "checkpoints",
    "eventTime": "checkpoint_time",
    "eventText": "message",
    "eventLocation": "location",
    "eventStatus": "tag",
    "errorMessage": "meta.message"
  },
  "statusMap": {
    "InfoReceived": "info_received",
    "InTransit": "in_transit",
    "OutForDelivery": "out_for_delivery",
    "AttemptFail": "failed_attempt",
    "AvailableForPickup": "available_for_pickup",
    "Delivered": "delivered",
    "Exception": "exception",
    "Pending": "pending"
  }
}
```
