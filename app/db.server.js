import { PrismaClient } from "@prisma/client";
import { sharedConfig } from "./orders/shared-config.server";

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaGlobal) {
    global.prismaGlobal = new PrismaClient();
  }
}

const base = global.prismaGlobal ?? new PrismaClient();

// Suppliers and brand terms are shared: a linked store that is not the hub uses the hub's (see orders/shared-config.server.js).
const prisma = sharedConfig(base);

/** The plain client, for code that must see each store's own rows (moving the setup when the hub changes). */
export const baseDb = base;

export default prisma;
