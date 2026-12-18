# Lambda container image: OR-Tools ships native code, so build on the Lambda base image.
FROM public.ecr.aws/lambda/python:3.12

COPY requirements.txt ${LAMBDA_TASK_ROOT}/
RUN pip install --no-cache-dir -r ${LAMBDA_TASK_ROOT}/requirements.txt --target ${LAMBDA_TASK_ROOT}

COPY api/seatmap_core ${LAMBDA_TASK_ROOT}/api/seatmap_core
COPY handler.py ${LAMBDA_TASK_ROOT}/
COPY seating ${LAMBDA_TASK_ROOT}/seating

CMD ["handler.handler"]
