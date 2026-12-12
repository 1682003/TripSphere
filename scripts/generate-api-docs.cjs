"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "docs", "api");

function walk(directory, extensions) {
  if (!fs.existsSync(directory)) return [];

  let files = [];

  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, item.name);

    if (item.isDirectory()) {
      if ([
        "node_modules", ".venv", ".next", "dist", "build",
        "coverage", "__pycache__", "playwright-report",
        "test-results"
      ].includes(item.name)) continue;

      files = files.concat(walk(full, extensions));
    } else if (extensions.some(ext => item.name.endsWith(ext))) {
      files.push(full);
    }
  }

  return files;
}

function relative(file) {
  return path.relative(root, file).replace(/\\/g, "/");
}

function lineAt(source, index) {
  return source.slice(0, index).split(/\r?\n/).length;
}

function normalizeRoute(route) {
  return route
    .replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, "{$1}")
    .replace(/\/+/g, "/")
    .replace(/\/$/, "") || "/";
}

function unique(routes) {
  const seen = new Set();

  return routes.filter(route => {
    const key = `${route.method}|${route.path}|${route.source}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) =>
    a.path.localeCompare(b.path) || a.method.localeCompare(b.method)
  );
}

function expressRoutes() {
  const files = walk(path.join(root, "backend"), [".js", ".cjs", ".mjs"]);
  const routes = [];
  const pattern =
    /\b(?:app|router|api|bookingRouter|authRouter|propertyRouter|reservationRouter|integrationRouter)\s*\.\s*(get|post|put|patch|delete|options|head)\s*\(\s*(['"`])([^'"`]+)\2/g;

  for (const file of files) {
    const source = fs.readFileSync(file, "utf8");
    let match;

    while ((match = pattern.exec(source)) !== null) {
      routes.push({
        method: match[1].toUpperCase(),
        path: normalizeRoute(match[3]),
        source: relative(file),
        service: "express",
        line: lineAt(source, match.index)
      });
    }
  }

  return unique(routes);
}

function pythonRoutes(folder, service) {
  const files = walk(path.join(root, folder), [".py"]);
  const routes = [];
  const pattern =
    /@\s*(?:app|router)\s*\.\s*(get|post|put|patch|delete|options|head)\s*\(\s*["']([^"']+)["']/g;

  for (const file of files) {
    const source = fs.readFileSync(file, "utf8");
    let match;

    while ((match = pattern.exec(source)) !== null) {
      routes.push({
        method: match[1].toUpperCase(),
        path: normalizeRoute(match[2]),
        source: relative(file),
        service: "express",
        line: lineAt(source, match.index),
        service
      });
    }
  }

  return unique(routes);
}

function json(name, value) {
  fs.writeFileSync(
    path.join(output, name),
    JSON.stringify(value, null, 2) + "\n",
    "utf8"
  );
}

function markdown(name, content) {
  fs.writeFileSync(path.join(output, name), content, "utf8");
}

function makeOpenApi(title, server, routes) {
  const paths = {};

  for (const route of routes) {
    if (!paths[route.path]) paths[route.path] = {};

    const parameters = [];
    const matcher = /\{([A-Za-z0-9_]+)\}/g;
    let match;

    while ((match = matcher.exec(route.path)) !== null) {
      parameters.push({
        name: match[1],
        in: "path",
        required: true,
        schema: { type: "string" }
      });
    }

    const operation = {
      tags: [route.path.split("/").filter(Boolean)[0] || "general"],
      summary: `${route.method} ${route.path}`,
      operationId:
        route.method.toLowerCase() + "_" +
        route.path.replace(/[{}]/g, "").replace(/[^A-Za-z0-9]+/g, "_"),
      description:
        `Source: ${route.source}, line ${route.line}. ` +
        "Consult the source handler and validators for exact business contracts.",
      parameters,
      responses: {
        "200": { description: "Successful response; inspect handler for exact schema." },
        "201": { description: "Resource created, where applicable." },
        "400": { description: "Invalid request or business validation failure." },
        "401": { description: "Authentication required or invalid." },
        "403": { description: "Caller is not authorized." },
        "404": { description: "Resource not found." },
        "409": { description: "Conflict or invalid state transition." },
        "500": { description: "Unexpected server error." }
      },
      "x-source-file": route.source,
      "x-source-line": route.line
    };

    if (["POST", "PUT", "PATCH"].includes(route.method)) {
      operation.requestBody = {
        required: false,
        description: "Verify exact request fields against source handlers and validators.",
        content: {
          "application/json": {
            schema: { type: "object", additionalProperties: true }
          }
        }
      };
    }

    paths[route.path][route.method.toLowerCase()] = operation;
  }

  return {
    openapi: "3.1.0",
    info: {
      title,
      version: "1.0.0",
      description:
        "Source-derived route inventory. Generic schemas are not verified field-level contracts."
    },
    servers: [{ url: server }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT"
        }
      }
    },
    paths
  };
}

function inventory(title, routes) {
  const lines = [
    `# ${title}`,
    "",
    `Discovered endpoints: **${routes.length}**`,
    "",
    "| Method | Path | Source file | Line |",
    "|---|---|---|---:|"
  ];

  for (const route of routes) {
    lines.push(
      `| ${route.method} | \`${route.path}\` | \`${route.source}\` | ${route.line} |`
    );
  }

  if (!routes.length) {
    lines.push("| Ã¢â‚¬â€ | No routes discovered | Ã¢â‚¬â€ | Ã¢â‚¬â€ |");
  }

  lines.push(
    "",
    "## Contract verification",
    "",
    "This inventory is extracted from source route declarations.",
    "Inspect handlers and validators for exact fields, authorization, status codes, errors and business rules.",
    "Generic schemas must not be treated as complete API contracts.",
    ""
  );

  return lines.join("\n");
}

function postman(routes) {
  return {
    info: {
      name: "TripSphere API Collection",
      description:
        "Source-derived API requests. Replace TODO bodies with source-verified examples.",
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
    },
    variable: [
      { key: "expressBaseUrl", value: "http://127.0.0.1:14011" },
      { key: "pricingBaseUrl", value: "http://127.0.0.1:18002" },
      { key: "searchBaseUrl", value: "http://127.0.0.1:18003" },
      { key: "authToken", value: "" },
      { key: "propertyId", value: "replace-with-synthetic-id" },
      { key: "reservationId", value: "replace-with-synthetic-id" }
    ],
    item: routes.map(route => {
      const postmanPath = route.path.replace(/\{([A-Za-z0-9_]+)\}/g, ":$1");
      const baseVariable = route.service === "pricing" ? "pricingBaseUrl" : route.service === "search" ? "searchBaseUrl" : "expressBaseUrl";
      const request = {
        method: route.method,
        header: [{ key: "Accept", value: "application/json" }],
        url: {
          raw: `{{${baseVariable}}}${postmanPath}`,
          host: [`{{${baseVariable}}}`],
          path: postmanPath.split("/").filter(Boolean)
        },
        description: `Source: ${route.source}, line ${route.line}.`
      };

      if (["POST", "PUT", "PATCH"].includes(route.method)) {
        request.header.push({ key: "Content-Type", value: "application/json" });
        request.body = {
          mode: "raw",
          raw: JSON.stringify({
            TODO: "Replace with source-verified request fields."
          }, null, 2),
          options: { raw: { language: "json" } }
        };
      }

      return {
        name: `${route.method} ${route.path}`,
        request,
        response: []
      };
    })
  };
}

const express = expressRoutes();
const pricing = pythonRoutes("pricing-service", "pricing");
const search = pythonRoutes("search-service", "search");

if (express.length === 0) {
  throw new Error("No Express routes found. Inspect backend route declarations.");
}

const all = [...express, ...pricing, ...search];

json("openapi-express.json", makeOpenApi(
  "TripSphere Booking API",
  "http://127.0.0.1:14011",
  express
));

json("openapi-pricing.json", makeOpenApi(
  "TripSphere Pricing API",
  "http://127.0.0.1:18002",
  pricing
));

json("openapi-search.json", makeOpenApi(
  "TripSphere Search API",
  "http://127.0.0.1:18003",
  search
));

json("tripsphere-postman-collection.json", postman(all));

markdown("express-endpoint-inventory.md",
  inventory("TripSphere Express API Endpoint Inventory", express));

markdown("pricing-endpoint-inventory.md",
  inventory("TripSphere Pricing API Endpoint Inventory", pricing));

markdown("search-endpoint-inventory.md",
  inventory("TripSphere Search API Endpoint Inventory", search));

const domains = [
  ["Property search", /propert|search/i],
  ["Availability", /availab|room/i],
  ["Inventory holds", /hold/i],
  ["Reservations", /reservation|booking/i],
  ["Payments", /payment|sandbox/i],
  ["Cancellation", /cancel/i],
  ["Refunds", /refund/i],
  ["Property inventory", /inventory|room.type|room_type/i]
];

const matrix = [
  "# TripSphere API Domain Coverage",
  "",
  "Route-name matching only; a match does not prove complete business behavior.",
  "",
  "| Domain | Matching routes | Review status |",
  "|---|---|---|"
];

for (const [name, pattern] of domains) {
  const matches = all.filter(route => pattern.test(route.path));
  matrix.push(
    `| ${name} | ${
      matches.length
        ? matches.map(route => `${route.method} ${route.path}`).join("<br>")
        : "No matching route discovered"
    } | ${matches.length ? "Found Ã¢â‚¬â€ verify handler" : "Review required"} |`
  );
}

markdown("domain-coverage-matrix.md", matrix.join("\n") + "\n");

const summary = {
  generatedAt: new Date().toISOString(),
  expressEndpoints: express.length,
  pricingEndpoints: pricing.length,
  searchEndpoints: search.length,
  totalEndpoints: all.length,
  postmanRequests: all.length,
  artifacts: [
    "openapi-express.json",
    "openapi-pricing.json",
    "openapi-search.json",
    "tripsphere-postman-collection.json",
    "express-endpoint-inventory.md",
    "pricing-endpoint-inventory.md",
    "search-endpoint-inventory.md",
    "domain-coverage-matrix.md"
  ]
};

json("generation-summary.json", summary);
console.log(JSON.stringify(summary, null, 2));