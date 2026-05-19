// Domain-specific error classes used by handlers. The HTTP wrapper in
// `http.ts` maps these to status codes.

export class UnauthorisedError extends Error {
  public readonly code = 'UNAUTHORISED';
  constructor(message = 'Not authorised') {
    super(message);
    this.name = 'UnauthorisedError';
  }
}

export class BadRequestError extends Error {
  public readonly code = 'BAD_REQUEST';
  constructor(message = 'Bad request') {
    super(message);
    this.name = 'BadRequestError';
  }
}

export class NotFoundError extends Error {
  public readonly code = 'NOT_FOUND';
  constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}
