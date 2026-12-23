#include <stdio.h>
#include <curl/curl.h>
#include "shapes/circle.h"

int main(void) {
  circle_t circle = {{0, 0}, 2};
  printf("%f\n", circle_area(&circle));
  return 0;
}
