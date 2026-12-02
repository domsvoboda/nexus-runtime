/* Synthetic HLSL preprocessing checks; no game assets or account required. */
#define COBJMACROS
#include <windows.h>
#include <d3dcompiler.h>
#include <stdio.h>
#include <string.h>
#include <ctype.h>

typedef HRESULT (WINAPI *preprocess_fn)(const void *, SIZE_T, const char *,
        const D3D_SHADER_MACRO *, ID3DInclude *, ID3DBlob **, ID3DBlob **);

int main(void)
{
    static const D3D_SHADER_MACRO defines[] = {{"SLOT3_RED_VALUE", "23"}, {NULL, NULL}};
    static const struct { const char *source, *expected; } cases[] = {
        {"#define PICK(n,k) SLOT##n##_##k##_VALUE\nPICK(3,RED)\n", "23"},
        {"#define AB 17\n#define JOIN(a,b) a ## b\nJOIN(A,B)\n", "17"},
        {"#define FN(x) x+1\n#define JOIN(a,b) a##b\nJOIN(F,N)(4)\n", "4+1"},
        {"#define X 99\n#define XY 11\n#define JOIN(a,b) a##b\nJOIN(X,Y)\n", "11"},
        {"#define JOIN(a,b) a##b\nJOIN(,a)\n", "a"},
        {"#define JOIN(a,b) a##b\nJOIN(b,)\n", "b"},
        {"#define STR(x) #x\n#define MIX(x) STR(x) x##Z\n#define AZ 5\nMIX(A)\n", "\"A\"5"},
        {"#define TEXT(x) \"a##b\" x\nTEXT(6)\n", "\"a##b\"6"},
    };
    HMODULE module = LoadLibraryA("d3dcompiler_47.dll");
    preprocess_fn preprocess = module ? (preprocess_fn)GetProcAddress(module, "D3DPreprocess") : NULL;
    unsigned int failures = 0, i;
    if (!preprocess) { puts("FAIL cannot load D3DPreprocess"); return 1; }
    for (i = 0; i < sizeof(cases)/sizeof(*cases); ++i)
    {
        ID3DBlob *output = NULL, *messages = NULL;
        HRESULT hr = preprocess(cases[i].source, strlen(cases[i].source), "synthetic", defines, NULL, &output, &messages);
        char compact[1024] = {0};
        SIZE_T at = 0;
        if (SUCCEEDED(hr) && output)
        {
            const char *text = ID3D10Blob_GetBufferPointer(output);
            SIZE_T size = ID3D10Blob_GetBufferSize(output), j;
            BOOL directive = FALSE, line_start = TRUE;
            for (j = 0; j < size && text[j] && at + 1 < sizeof(compact); ++j)
            {
                if (line_start && text[j] == '#') directive = TRUE;
                if (!directive && !isspace((unsigned char)text[j])) compact[at++] = text[j];
                if (text[j] == '\n') { directive = FALSE; line_start = TRUE; }
                else if (!isspace((unsigned char)text[j])) line_start = FALSE;
            }
        }
        if (FAILED(hr) || strcmp(compact, cases[i].expected))
        {
            ++failures;
            printf("FAIL case %u hr=%08lx got=%s expected=%s\n", i, hr, compact, cases[i].expected);
        }
        if (output) ID3D10Blob_Release(output);
        if (messages) ID3D10Blob_Release(messages);
    }
    FreeLibrary(module);
    printf("CHECKS %u FAILURES %u\n", i, failures);
    return failures ? 1 : 0;
}
