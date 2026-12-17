class BadRequest(Exception):
    """A problem the caller can fix; the message is safe to show."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status
