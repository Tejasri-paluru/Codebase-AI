class CodebaseAIError(Exception):
    """Base application exception."""

    status_code: int = 500

    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code


class ValidationError(CodebaseAIError):
    status_code = 400


class SecurityError(CodebaseAIError):
    status_code = 400


class NotFoundError(CodebaseAIError):
    status_code = 404


class ConflictError(CodebaseAIError):
    status_code = 409


class ExternalServiceError(CodebaseAIError):
    status_code = 502
