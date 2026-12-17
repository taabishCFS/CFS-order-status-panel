// Staff permissions belong to the store the person is signed in to, even when they act on an order of another linked store: the switched
// session (see orders/order-scope.server.js) keeps that store as `homeShop`, and every permission check asks for it.
export const permShop = (session) => session?.homeShop ?? session?.shop;
