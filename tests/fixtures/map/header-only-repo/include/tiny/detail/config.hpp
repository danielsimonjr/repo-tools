#pragma once
#if defined(_WIN32)
#define TINY_API __declspec(dllexport)
#else
#define TINY_API
#endif
